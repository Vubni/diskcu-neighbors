import hashlib
import hmac
import json
import re
import tempfile
import threading
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

import server


TOKEN = "fixture-bot-token"
ADMIN = 9999
ROOM = {"wing": "A", "num": 305, "side": "a"}


def signed_init_data(user, *, age=0, token=TOKEN):
    fields = {
        "auth_date": str(int(time.time()) - age),
        "query_id": "test-query",
        "user": json.dumps(user, ensure_ascii=False),
    }
    message = "\n".join(f"{key}={value}" for key, value in sorted(fields.items()))
    key = hmac.new(b"WebAppData", token.encode(), hashlib.sha256).digest()
    fields["hash"] = hmac.new(key, message.encode(), hashlib.sha256).hexdigest()
    return urlencode(fields)


class QuietHandler(server.Handler):
    def log_message(self, *_):
        pass


class TestHTTPServer(server.ThreadingHTTPServer):
    # Keep the listener queue above the number of simultaneous SQLite clients.
    request_queue_size = 16


class ApiTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        settings = patch.multiple(
            server, TOKEN=TOKEN, DEMO=False, ADMIN_TELEGRAM_ID=ADMIN,
            DB=str(Path(temporary.name) / "rooms.sqlite3"),
        )
        settings.start()
        self.addCleanup(settings.stop)
        server.setup()
        http = TestHTTPServer(("127.0.0.1", 0), QuietHandler)
        thread = threading.Thread(target=http.serve_forever, kwargs={"poll_interval": 0.01})
        thread.start()
        self.addCleanup(http.server_close)
        self.addCleanup(thread.join)
        self.addCleanup(http.shutdown)
        self.url = f"http://127.0.0.1:{http.server_port}"

    def request(self, path, body=None, headers=None):
        request = Request(self.url + path, data=body, headers=headers or {})
        try:
            response = urlopen(request, timeout=5)
        except HTTPError as error:
            response = error
        with response:
            return response.status, response.headers, response.read()

    def post(self, route, data=None, *, user_id=1, name=None, expected=200):
        user = {"id": user_id, "first_name": name or f"Resident {user_id}"}
        status, _, body = self.request(
            f"/api/{route}", json.dumps({} if data is None else data).encode(),
            {"Content-Type": "application/json", "Authorization": "tma " + signed_init_data(user)},
        )
        result = json.loads(body)
        self.assertEqual(status, expected, result)
        return result

    def join(self, user_id, room=ROOM, capacity=None):
        data = dict(room, consent=server.POLICY_VERSION)
        if capacity is not None:
            data["capacity"] = capacity
        return self.post("join", data, user_id=user_id)

    def test_api_rejects_missing_tampered_expired_future_and_wrong_token(self):
        user = {"id": 1, "first_name": "Resident"}
        valid = signed_init_data(user)
        variants = {
            "missing": "",
            "altered signed user": valid.replace("Resident", "Different"),
            "expired": signed_init_data(user, age=7200),
            "future": signed_init_data(user, age=-120),
            "wrong key": signed_init_data(user, token="wrong-token"),
            "invalid identity": signed_init_data({"id": "1", "first_name": "Resident"}),
        }
        for scenario, data in variants.items():
            with self.subTest(scenario=scenario):
                status, _, _ = self.request("/api/state", b"{}", {
                    "Content-Type": "application/json", "Authorization": "tma " + data,
                })
                self.assertEqual(status, 401)
        self.assertIsNone(self.post("state")["me"])

    def test_malformed_requests_return_controlled_errors(self):
        data = signed_init_data({"id": 1, "first_name": "Resident"})
        for content, body, expected in (
            ("text/plain", b"{}", 415),
            ("application/json", b"anything other than JSON", 400),
            ("application/json", b"[]", 400),
            ("application/json", b" " * 8193, 400),
        ):
            with self.subTest(content=content, length=len(body)):
                status, _, _ = self.request("/api/state", body, {
                    "Content-Type": content, "Authorization": "tma " + data,
                })
                self.assertEqual(status, expected)
        self.post("unknown", expected=403)
        self.join(1, capacity=3)
        self.post("unknown", expected=404)

    def test_assets_match_fingerprints_and_cache_policy(self):
        status, headers, body = self.request("/")
        self.assertEqual(status, 200)
        self.assertIn(headers["Cache-Control"], ("no-cache", "no-store"))
        urls = re.findall(rb'(?:src|href)="(/[^"]+\.[0-9a-f]{12}\.(?:js|css))"', body)
        stems = {url.decode().split(".")[0] for url in urls}
        self.assertTrue({"/app", "/map", "/style"} <= stems)
        for url in urls:
            with self.subTest(url=url):
                status, headers, data = self.request(url.decode())
                self.assertEqual(status, 200)
                self.assertIn("immutable", headers["Cache-Control"])
                self.assertEqual(url.split(b".")[-2].decode(), hashlib.sha256(data).hexdigest()[:12])
        self.assertEqual(self.request("/missing.js")[0], 404)

    def test_stylesheet_fonts_are_local_and_cacheable(self):
        css = self.request("/style.css")[2]
        fonts = re.findall(rb'url\("([^"]+\.woff2)"\)', css)
        self.assertEqual(len(fonts), 2)
        for path in fonts:
            with self.subTest(path=path):
                self.assertTrue(path.startswith(b"/fonts/"))
                status, headers, data = self.request(path.decode())
                self.assertEqual(status, 200)
                self.assertEqual(headers["Content-Type"], "font/woff2")
                self.assertIn("immutable", headers["Cache-Control"])
                self.assertEqual(data[:4], b"wOF2")

    def test_join_move_and_neighbor_scope(self):
        self.assertIsNone(self.post("lookup", ROOM)["capacity"])
        self.assertEqual(self.join(1, capacity=3)["me"]["capacity"], 3)
        self.join(2)
        self.join(3, {**ROOM, "side": "b"}, 2)
        self.join(4, {**ROOM, "num": 405})
        self.join(5, {**ROOM, "wing": "B"}, 4)
        self.join(6, {**ROOM, "num": 306}, 2)
        people = self.post("state")["neighbors"]
        self.assertEqual({person["id"] for person in people}, {2, 3, 6})
        self.join(1, {**ROOM, "num": 405})
        state = self.post("state")
        self.assertEqual((state["me"]["num"], state["me"]["capacity"]), (405, 3))
        self.assertEqual([person["id"] for person in state["neighbors"]], [4])
        self.assertEqual([person["id"] for person in self.post("residents", ROOM)["people"]], [2])

    def test_invalid_capacity_never_creates_a_registration(self):
        for capacity in (0, 1, 5, True, 2.5, "3", None):
            with self.subTest(capacity=capacity):
                self.post("join", {**ROOM, "capacity": capacity, "consent": server.POLICY_VERSION}, expected=400)
        for change in ({"wing": "Z"}, {"num": "NaN"}, {"side": "c"}):
            self.post("lookup", {**ROOM, **change}, expected=400)
        self.assertIsNone(self.post("state")["me"])
        self.assertIsNone(self.post("lookup", ROOM)["capacity"])

    def test_only_registered_residents_can_browse_and_preview_is_limited(self):
        self.post("browse", {"wing": "A"}, expected=403)
        self.post("residents", ROOM, expected=403)
        self.join(1, capacity=2)
        for user_id in (2, 3, 4, 5):
            self.join(user_id)
        rooms = self.post("browse", {"wing": "A"})["rooms"]
        room = next(room for room in rooms if (room["num"], room["side"]) == (305, "a"))
        self.assertEqual((room["occupied"], room["capacity"], len(room["preview"])), (5, 2, 3))
        people = self.post("residents", ROOM)["people"]
        self.assertCountEqual([person["id"] for person in people], [1, 2, 3, 4, 5])

    def test_building_a_first_floor_uses_the_room_numbers_on_the_plan(self):
        address = {"wing": "A", "num": 101, "side": "b"}
        state = self.join(1, address, capacity=3)
        self.assertTrue(state["me"]["single"])
        self.assertEqual(self.post("lookup", {**address, "side": "a"})["capacity"], 3)
        self.post("lookup", {**address, "num": 110}, expected=400)
        rooms = self.post("browse", {"wing": "A"})["rooms"]
        first_floor = {(room["num"], room["side"]): room["occupied"]
                        for room in rooms if room["num"] < 200 }
        expected = {(num, ""): int(num == 101) for num in range(101, 108)}
        expected.update({(num, side): 0 for num in (108, 109) for side in ("a", "b")})
        self.assertEqual(first_floor, expected)
        people = self.post("residents", {**address, "side": ""})["people"]
        self.assertEqual([person["id"] for person in people], [1])

    def test_complete_building_d_floors_are_listed_with_single_rooms(self):
        self.join(1, capacity=3)
        rooms = self.post("browse", {"wing": "D"})["rooms"]
        for floor in (2, 3, 4):
            expected = {(floor * 100 + block, side)
                        for block in range(1, 17)
                        for side in (("",) if block in (3, 16) else ("a", "b"))}
            actual = {(room["num"], room["side"]) for room in rooms if room["num"] // 100 == floor}
            self.assertEqual(actual, expected)
        address = {"wing": "D", "num": 203, "side": "b"}
        state = self.join(2, address, capacity=3)
        self.assertTrue(state["me"]["single"])
        self.assertEqual([person["id"] for person in
                          self.post("residents", {**address, "side": ""})["people"]], [2])

    def test_capacity_inference_does_not_invent_rooms_outside_floor_plans(self):
        self.join(1, {"wing": "D", "num": 303, "side": "a"}, capacity=3)
        rooms = self.post("browse", {"wing": "D"})["rooms"]
        self.assertEqual({r["num"] // 100 for r in rooms}, {1, 2, 3, 4})
        linked = next(r for r in rooms if r["num"] == 403)
        self.assertEqual((linked["side"], linked["capacity"]), ("", 3))
        self.join(2, {"wing": "C", "num": 407, "side": "b"}, capacity=2)
        rooms = self.post("browse", {"wing": "C"})["rooms"]
        self.assertEqual([(r["num"],r["side"]) for r in rooms], [(407,"b")])

    def test_concurrent_first_registrations_keep_every_resident(self):
        residents = list(range(20, 28))
        with ThreadPoolExecutor(max_workers=8) as pool:
            states = list(pool.map(lambda user_id: self.join(user_id, capacity=3), residents))
        self.assertEqual([state["me"]["id"] for state in states], residents)
        people = self.post("residents", ROOM, user_id=residents[0])["people"]
        self.assertCountEqual([person["id"] for person in people], residents)
        self.assertEqual(self.post("lookup", ROOM)["capacity"], 3)

    def test_resize_updates_linked_floors_but_not_floor_two(self):
        self.join(1, capacity=3)
        self.join(2, {**ROOM, "num": 405})
        self.join(3, {**ROOM, "num": 205}, 2)
        self.post("resize", {**ROOM, "capacity": 4}, user_id=2, expected=403)
        self.assertEqual(self.post("resize", {**ROOM, "capacity": 4})["me"]["capacity"], 4)
        self.assertEqual(self.post("lookup", {**ROOM, "num": 405})["capacity"], 4)
        self.assertEqual(self.post("lookup", {**ROOM, "num": 505})["capacity"], 4)
        self.assertEqual(self.post("lookup", {**ROOM, "num": 205})["capacity"], 2)

    def test_admin_resolves_current_conflicts_and_rejects_stale_requests(self):
        self.post("admin-list", user_id=ADMIN, expected=403)
        self.join(ADMIN, {**ROOM, "wing": "C"}, 2)
        self.join(1, capacity=2)
        self.join(2, {**ROOM, "num": 405}, 3)
        self.post("admin-list", expected=403)
        self.post("resize", {**ROOM, "capacity": 4}, expected=409)
        conflicts = self.post("admin-list", user_id=ADMIN)["conflicts"]
        self.assertEqual(len(conflicts), 1)
        self.assertEqual(conflicts[0]["reports"], [{"num": 305, "capacity": 2}, {"num": 405, "capacity": 3}])
        resolve = {**ROOM, "capacity": 4, "reports": conflicts[0]["reports"]}
        self.post("resolve-capacity", resolve, expected=403)
        self.post("resolve-capacity", {**resolve, "reports": []}, user_id=ADMIN, expected=409)
        result = self.post("resolve-capacity", resolve, user_id=ADMIN)
        self.assertEqual(result["conflicts"], [])
        self.assertEqual(self.post("lookup", ROOM)["capacity"], 4)
        self.assertEqual(self.post("lookup", {**ROOM, "num": 405})["capacity"], 4)
        self.post("resolve-capacity", resolve, user_id=ADMIN, expected=409)

    def test_admin_removal_checks_address_and_cannot_remove_a_moved_resident(self):
        self.post("admin-list", user_id=ADMIN, expected=403)
        self.join(ADMIN, {**ROOM, "wing": "C"}, 2)
        self.join(1, capacity=2)
        self.join(1, {**ROOM, "num": 306}, 3)
        self.post("evict", {**ROOM, "id": 1}, expected=403)
        self.post("evict", {**ROOM, "id": 1}, user_id=ADMIN, expected=409)
        self.assertEqual(self.post("state")["me"]["num"], 306)
        self.assertTrue(self.post("evict", {**ROOM, "num": 306, "id": 1}, user_id=ADMIN)["ok"])
        self.assertIsNone(self.post("state")["me"])

    def test_setup_normalizes_legacy_capacities_and_keeps_profiles(self):
        self.join(1, capacity=2)
        self.join(2, {**ROOM, "num": 306}, 4)
        with closing(server.connect()) as database, database:
            database.execute("UPDATE rooms SET capacity=1 WHERE num=305")
            database.execute("UPDATE rooms SET capacity=5 WHERE num=306")
        server.setup()
        server.setup()
        self.assertEqual(self.post("state")["me"]["capacity"], 2)
        self.assertEqual(self.post("state", user_id=2)["me"]["capacity"], 4)

    def test_single_room_keeps_one_capacity_and_directory_entry(self):
        room = {**ROOM, "num": 303}
        self.join(1, room, 3)
        self.assertEqual(self.post("lookup", {**room, "side": "b"})["capacity"], 3)
        self.assertEqual(self.join(2, {**room, "side": "b"})["me"]["capacity"], 3)
        rooms = self.post("browse", {"wing": "A"})["rooms"]
        self.assertEqual([(r["side"], r["occupied"]) for r in rooms if r["num"] == 303], [("", 2)])

    def test_compressed_assets_decode_to_the_original_bytes(self):
        import gzip

        for path in ("/map.js", "/app.js", "/style.css", "/telegram-web-app.js"):
            _, _, original = self.request(path)
            _, headers, payload = self.request(path, headers={"Accept-Encoding": "gzip, br"})
            self.assertEqual(headers["Vary"], "Accept-Encoding")
            self.assertEqual(headers["Content-Encoding"], "gzip")
            self.assertEqual(gzip.decompress(payload), original)
            _, headers, plain = self.request(path, headers={"Accept-Encoding": "gzip;q=0"})
            self.assertNotIn("Content-Encoding", headers)
            self.assertEqual(plain, original)

    def test_find_people_across_wings(self):
        self.post("find-people", {"query":"артем"}, expected=403)
        self.join(1,capacity=3)
        self.join(2,dict(ROOM,wing="B"),capacity=3)
        with closing(server.connect()) as db, db:
            db.execute("UPDATE people SET name='Артём',username='UniqueGuy' WHERE id=2")
        for query in ("АРТЕМ","@uniqueGUY","unique"):
            rows=self.post("find-people", {"query":query})["people"]
            self.assertEqual([(p["name"],p["wing"],p["num"]) for p in rows],[("Артём","B",305)])
        for query in ("@артем","%_","@",""):
            self.assertEqual(self.post("find-people",{"query":query})["people"],[])

    def test_activity_scope_muting_and_stale_ack(self):
        self.join(1,capacity=3)
        token=self.join(2)["activity"]
        self.assertEqual(token,{})
        first=self.post("state")["activity"]["neighbor"]["unread"]
        self.join(3,dict(ROOM,side="b"),capacity=3)
        newer=self.post("activity",{"kind":"neighbor","read":first})["neighbor"]["unread"]
        self.assertTrue(newer and newer!=first)
        self.post("activity",{"kind":"neighbor","enabled":False})
        self.join(4)
        self.post("agreements",dict(action="propose",scope="room",address=["A",305,"a"],
                  format=2,topic=0,text="Тихо после 23"),user_id=2)
        events=self.post("state")["activity"]
        self.assertEqual(events["neighbor"],dict(enabled=False,unread=None))
        self.assertTrue(events["agreement"]["unread"])
        self.assertNotIn("agreement",self.post("state",user_id=3)["activity"])
        self.assertIsNone(self.join(1,dict(ROOM,num=306),capacity=3)["activity"]["agreement"]["unread"])
        self.post("remove-profile")
        self.assertEqual(self.join(1)["activity"],{})

    @patch.object(server,"MARKET_APPROVED",False)
    def test_market_locked_even_with_confirmation(self):
        self.assertFalse(self.join(1,capacity=3)["marketEnabled"])
        self.post("market",{"confirm":True},expected=403)

    def test_listing_upload_confirmation_and_cooldown_without_telegram(self):
        import base64
        import os
        with patch.dict(os.environ,BOT_TOKEN=TOKEN,APP_URL="https://example.test"):
            import bot
        image=b"\xff\xd8\xff"+b"x"*9000+b"\xff\xd9"
        listing=dict(wing="A",kind="Продам",title="Лампа",price="700",priceMax="1500",priceMode="range",
                     description=" Первая строка\nВторая\n\n\nПоследняя",photos=[
            base64.b64encode(image).decode()]*10)
        self.join(1,capacity=3)
        with patch.object(server,"MARKET_APPROVED",True), patch.object(bot,"send_listing") as send:
            self.post("market",listing,expected=403)
            listing["confirm"]=True
            self.post("market",dict(listing,photos=listing["photos"]*2),expected=400)
            send.assert_not_called()
            self.assertTrue(self.post("market",listing)["ok"])
            self.post("market",listing,expected=429)
            send.assert_called_once()
            self.assertEqual(send.call_args.args[2],"700–1 500 ₽")
            self.assertEqual(send.call_args.args[4]["description"],"Первая строка\nВторая\n\nПоследняя")
            self.assertIsNone(send.call_args.args[3])
            self.assertEqual(send.call_args.args[-1],[image]*10)

    def test_listing_amount_modes(self):
        for kind, fields, label in [
            ("Продам",dict(price="1500"),"1 500 ₽"),
            ("Куплю",dict(price="1500"),"До 1 500 ₽"),
            ("Продам",dict(price="1",priceMode="from"),"От 1 ₽"),
            ("Продам",dict(price="9999999",priceMode="to"),"До 9 999 999 ₽"),
            ("Куплю",dict(price="200",priceMax="2500",priceMode="range"),"200–2 500 ₽"),
            ("Продам",dict(price="800",priceMode="bargain"),"800 ₽, торг"),
            ("Куплю",dict(priceMode="negotiable"),"По договорённости"),
            ("Отдам",dict(price="500",priceMode="exact"),"Бесплатно"),
        ]:
            with self.subTest(kind=kind,fields=fields):
                self.assertEqual(server.listing_amount(kind,fields),label)
        for fields in [dict(priceMode="other",price="1"),dict(priceMode="bargain",price="100"),
                       dict(priceMode="range",price="500"),dict(priceMode="range",price="500",priceMax="500"),
                       dict(priceMode="range",price="500",priceMax="100"),
                       *[dict(price=x) for x in ("0","012","3.5","50 ₽","10000000",10,None,False)]]:
            with self.subTest(fields=fields),self.assertRaises(server.Problem):
                server.listing_amount("Куплю",fields)

    def test_pasted_profile_link_and_reversed_name(self):
        self.join(1,capacity=2)
        with closing(server.connect()) as db,db:
            db.execute("UPDATE people SET name='Иван Карпов',username='Karpov123' WHERE id=1")
        for query in ("  Карпов   ИВАН ","https://t.me/Karpov123/","t.me/karpov123","Иван  Карпов"):
            self.assertEqual([p["id"] for p in self.post("find-people",{"query":query})["people"]],[1])
