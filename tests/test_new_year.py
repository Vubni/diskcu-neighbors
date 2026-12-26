"""Both New Year cards, with an isolated database and no Telegram connection."""
import io
import json
import tempfile
import time
import unittest
from contextlib import redirect_stdout
from datetime import datetime
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError

from PIL import Image

import bot
import server


class StopPolling(Exception):
    pass


class NewYearTest(unittest.TestCase):
    group = -1004313254279

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for override in (patch.multiple(server, DB=str(Path(tmp.name)/"rooms.sqlite"), DEMO=False),
                         patch.multiple(bot, FLOOD_CHAT_ID=self.group, URL="https://diskcu.vubni.ru"),
                         patch.object(time,"time",return_value=server.NEW_YEAR_START),
                         patch.object(time,"sleep"), patch.object(bot,"urlopen",side_effect=AssertionError("network"))):
            override.start()
            self.addCleanup(override.stop)
        server.setup()
        self.db = server.connect()
        self.addCleanup(self.db.close)
        for uid in range(1,9):
            with self.db:
                server.api(self.db,"join",dict(wing="A",num=305,side="a",capacity=3,consent=server.POLICY_VERSION),
                           dict(id=uid,first_name="<Я&>",last_name="Фамилия"))
        for uid in (1,2,3,4,7,8):
            self.switch(uid,"telegram",True)
        self.switch(8,"neighbor",False)
        self.switch(8,"agreement",False)
        with self.db:
            self.db.execute("DELETE FROM activity WHERE resident=2")
            self.db.execute("INSERT INTO testers VALUES ('tester',7,'A',305,'a')")
        self.photos = []

    def switch(self, uid, kind, enabled):
        with self.db:
            server.api(self.db,"activity",dict(kind=kind,enabled=enabled),dict(id=uid,first_name="Тест"))

    def telegram(self, method, **data):
        if method=="getChat":
            self.assertEqual(data["chat_id"],self.group)
            return dict(id=self.group,type="supergroup",is_forum=True)
        if method=="getMe":
            return dict(username="disk_new_bot")
        self.assertEqual(method,"sendPhoto")
        self.assertTrue(data["disable_notification"])
        self.photos.append(data)
        uid = data["chat_id"]
        file_id = "outside" if uid==self.group else "inside"
        return dict(chat={"id":uid},message_id=40+len(self.photos),photo=[{"file_id":file_id}])

    def statuses(self):
        return dict(self.db.execute("SELECT resident,status FROM new_year_delivery"))

    def test_preview_is_offline_and_assets_fit(self):
        with patch.object(bot,"call") as api, redirect_stdout(io.StringIO()) as output:
            bot.preview_new_year()
        api.assert_not_called()
        self.assertIn("/s_novym_godom",output.getvalue())
        self.assertNotIn("#",output.getvalue())
        self.assertIn("Получателей в личке: 4",output.getvalue())
        self.assertFalse(self.statuses())
        self.assertFalse(self.db.execute("SELECT * FROM new_year_2027").fetchone())
        for path in (bot.NEW_YEAR_GROUP,bot.NEW_YEAR_PRIVATE):
            with Image.open(path) as image:
                self.assertEqual(image.format,"JPEG")
                self.assertEqual(image.size,(1536,1024))
                image.verify()
        for text in (bot.NEW_YEAR_CAPTION,bot.new_year_private("🍊"*500,8)[0]):
            self.assertLessEqual(len(text.encode("utf-16-le")),2048)
        self.assertNotIn("годом, !",bot.new_year_private("",8)[0])

    def test_optional_link_refusals_and_missed_midnight(self):
        with patch.object(bot,"call",side_effect=self.telegram):
            with patch.object(time,"time",return_value=server.NEW_YEAR_START+60), self.assertRaises(ValueError):
                bot.broadcast_new_year(self.db)
            with self.db:
                self.db.execute("INSERT INTO new_year_2027 VALUES (1,42,'inside')")
            for uid in (5,6,7,8):
                self.assertFalse(bot.send_new_year_private(self.db,uid,requested_by="Тест"))
            for t in (-1,1800,86400):
                with patch.object(time,"time",return_value=server.NEW_YEAR_START+t):
                    self.assertFalse(bot.send_new_year_private(self.db,1,requested_by="Тест"))
            self.assertFalse(self.photos)
            self.assertTrue(bot.send_new_year_private(self.db,2,requested_by="Тест"))
            self.assertEqual(len(self.photos),1)

    def test_midnight_only_and_no_late_retry(self):
        self.assertEqual(server.NEW_YEAR_START,datetime.fromisoformat("2026-12-31T21:00:00+00:00").timestamp())
        for delta in (-1,-0.001,0,0.001,59.99,60,1799,1800,86400,365*86400):
            with patch.object(time,"time",return_value=server.NEW_YEAR_START+delta):
                self.assertEqual(bot.new_year_window(60),0<=delta<60)
                self.assertEqual(bot.new_year_window(),0<=delta<1800)
        def throttle(method,**data):
            if method=="sendPhoto":
                time.time.return_value=server.NEW_YEAR_START+60
                raise HTTPError("fixture",429,"slow",{},io.BytesIO(b'{"parameters":{"retry_after":60}}'))
            return self.telegram(method,**data)
        with patch.object(bot,"call",side_effect=throttle) as api, self.assertRaises(RuntimeError):
            bot.broadcast_new_year(self.db)
        self.assertEqual(sum(c.args[0]=="sendPhoto" for c in api.call_args_list),1)

    def test_timer_and_guards(self):
        timer = Path("deploy/diskcu-neighbors-new-year.timer").read_text()
        stamp = timer.split("OnCalendar=")[1].split(" UTC")[0]
        self.assertEqual(datetime.fromisoformat(stamp+"+00:00").timestamp(),server.NEW_YEAR_START)
        with patch.object(bot,"call") as api:
            for setting in (patch.object(server,"DEMO",True), patch.object(bot,"FLOOD_CHAT_ID",-99),
                            patch.object(time,"time",return_value=server.NEW_YEAR_START-1),
                            patch.object(time,"time",return_value=server.NEW_YEAR_START+1800)):
                with setting, self.assertRaises(ValueError):
                    bot.broadcast_new_year(self.db)
            api.assert_not_called()
            api.return_value = dict(id=self.group,type="supergroup",is_forum=False)
            with self.assertRaises(ValueError):
                bot.broadcast_new_year(self.db)
            api.side_effect = [dict(id=self.group,type="supergroup",is_forum=True),dict(username="other")]
            with self.assertRaises(ValueError):
                bot.broadcast_new_year(self.db)
            self.assertFalse(self.db.execute("SELECT * FROM new_year_2027").fetchone())

    def test_forum_then_private_opt_ins_recheck_cache_and_cleanup(self):
        def send(method,**data):
            if data.get("chat_id")==self.group and method=="sendPhoto":
                self.switch(3,"telegram",False)
                with self.db:
                    self.db.execute("DELETE FROM people WHERE id=4")
            return self.telegram(method,**data)
        with patch.object(bot,"call",side_effect=send):
            bot.broadcast_new_year(self.db)
            server.setup()
            bot.broadcast_new_year(self.db)
        self.assertEqual([p["chat_id"] for p in self.photos],[self.group,1,2])
        public, first, second = self.photos
        self.assertNotIn("message_thread_id",public)
        self.assertNotIn("parse_mode",public)
        self.assertTrue(public["caption"].endswith("\n\n/s_novym_godom"))
        self.assertNotIn("#",str(public["reply_markup"])+public["caption"]+str(first["reply_markup"]))
        raw = public["caption"].encode("utf-16-le")
        parts = {e["type"]:raw[2*e["offset"]:2*(e["offset"]+e["length"])].decode("utf-16-le")
                 for e in public["caption_entities"]}
        self.assertEqual(parts,dict(bold="С Новым годом!",mention="@egor_vubni",
                                    blockquote=bot.NEW_YEAR_NOTE,bot_command="/s_novym_godom"))
        self.assertNotIn("Фамилия",str(public["caption"]))
        self.assertIn("?start=newyear2027",str(public["reply_markup"]))
        self.assertEqual(public["uploads"]["photo"],bot.NEW_YEAR_GROUP.read_bytes())
        self.assertEqual(first["uploads"]["photo"],bot.NEW_YEAR_PRIVATE.read_bytes())
        self.assertIn("&lt;Я&amp;&gt;",first["caption"])
        self.assertNotIn("Фамилия",first["caption"])
        self.assertIn("t.me/c/4313254279/41",str(first["reply_markup"]))
        self.assertEqual(second["photo"],"inside")
        self.assertEqual(self.statuses(),{1:"sent",2:"sent",3:"skipped"})
        with self.db:
            server.expire_profiles(self.db,server.NEW_YEAR_START+86400)
        self.assertFalse(self.statuses())
        self.assertEqual(self.db.execute("SELECT message_id FROM new_year_2027").fetchone()[0],41)

    def test_ambiguous_group_delivery_blocks_every_replay(self):
        def fail(method,**data):
            result = self.telegram(method,**data)
            if method=="sendPhoto":
                raise TimeoutError()
            return result
        with patch.object(bot,"call",side_effect=fail):
            with self.assertRaises(TimeoutError):
                bot.broadcast_new_year(self.db)
            with self.assertRaises(RuntimeError):
                bot.broadcast_new_year(self.db)
        self.assertEqual(len(self.photos),1)
        self.assertFalse(bot.send_new_year_private(self.db,42,requested_by="Саша"))

    def test_private_failures_and_rate_limit_recheck(self):
        def reject(method,**data):
            result = self.telegram(method,**data)
            uid = data.get("chat_id")
            if uid==1:
                raise TimeoutError()
            if uid==2:
                raise HTTPError("fixture",403,"blocked",{},None)
            if uid==3:
                self.switch(3,"telegram",False)
                raise HTTPError("fixture",429,"slow",{},io.BytesIO(b'{"parameters":{"retry_after":3}}'))
            if uid==4:
                result["chat"]["id"]=999
            return result
        with patch.object(bot,"call",side_effect=reject):
            bot.broadcast_new_year(self.db)
            bot.broadcast_new_year(self.db)
        self.assertEqual(self.statuses(),{1:"unconfirmed",2:"unavailable",3:"skipped",4:"unconfirmed"})
        self.assertEqual(len(self.photos),5)
        time.sleep.assert_any_call(4)

    def test_private_start_link_and_buttons_in_polling(self):
        with self.db:
            self.db.execute("INSERT INTO new_year_2027 VALUES (1,41,'inside')")
            self.db.execute("INSERT INTO new_year_delivery(resident) VALUES (1)")
        msg = {"text":"/start newyear2027","from":{"first_name":"Аня"}}
        updates = [dict(update_id=i,message=dict(msg,chat=dict(type=kind,id=uid)))
                   for i,(kind,uid) in enumerate((("supergroup",self.group),("private",1),("private",99)))]
        for i,choice in enumerate(("1","0","bad","2"),3):
            updates.append(dict(update_id=i,callback_query={"id":str(i),"from":{"id":99},"data":"ny27:"+choice}))
        answers = []
        def poll(method,**data):
            if method in ("setChatMenuButton","setMyCommands"):
                return True
            if method=="getUpdates":
                self.assertIn("callback_query",data["allowed_updates"])
                if data["offset"]:
                    self.assertEqual(data["offset"],7)
                    raise StopPolling()
                return updates
            if method=="answerCallbackQuery":
                answers.append(data)
                if data["callback_query_id"]=="4":
                    raise HTTPError("fixture",400,"expired",{},None)
                return True
            return self.telegram(method,**data)
        with patch.object(bot,"call",side_effect=poll), self.assertRaises(StopPolling):
            bot.run()
        self.assertEqual([p["chat_id"] for p in self.photos],[1,99])
        self.assertIn("Аня",self.photos[1]["caption"])
        self.assertEqual(self.statuses(),{1:"sent"})
        self.assertFalse(bot.send_new_year_private(self.db,1))
        self.assertEqual(len(answers),4)
        self.assertIn("🍊",answers[0]["text"])
        self.assertNotIn("text",answers[2])
        self.assertTrue(answers[3]["show_alert"])
        self.assertNotIn("chat_id",answers[3])

    def test_mandarins_are_distinct_stable_and_fit_alerts(self):
        keys = [b["callback_data"] for b in bot.new_year_private("Ника",1)[1][0]]
        self.assertEqual(len(keys),3)
        for uid in range(1,49):
            values = [bot.new_year_answer(uid,key) for key in keys]
            self.assertEqual(len(set(values)),3)
            self.assertEqual(values,[bot.new_year_answer(uid,key) for key in keys])
            for answer in values:
                self.assertLessEqual(len(answer.encode("utf-16-le")),400)

    def test_multipart_jpeg_and_silent_flag(self):
        payload = json.dumps(dict(ok=True,result=dict(chat={"id":1},message_id=42))).encode()
        with patch.object(bot,"urlopen",return_value=io.BytesIO(payload)) as api:
            bot.send_postcard(1,"Тест",bot.NEW_YEAR_PRIVATE.read_bytes(),bot.NEW_YEAR_BUTTONS,silent=True)
        body = api.call_args.args[0].data
        self.assertIn(b'Content-Type: image/jpeg',body)
        self.assertIn(b'attach://photo',body)
        self.assertIn(b'name="disable_notification"\r\n\r\ntrue',body)
