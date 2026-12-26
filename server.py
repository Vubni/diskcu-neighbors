from datetime import date, datetime, timedelta, timezone
import base64
import gzip
import hashlib
import hmac
import http.client
import json
import os
import re
import secrets
import sqlite3
import threading
import time
from contextlib import closing
from functools import lru_cache
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import urlopen
from auth import validate_init_data

ROOT = Path(__file__).parent
DEMO = os.getenv("DEMO") == "1"
TOKEN = os.getenv("BOT_TOKEN", "")
ADMIN_TELEGRAM_ID = int(os.getenv("ADMIN_TELEGRAM_ID") or "0") or None
DB = os.getenv("DATABASE", "neighbors.sqlite3") + (".demo" if DEMO else "")


class Problem(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def connect():
    db = sqlite3.connect(DB, timeout=10)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    return db


SINGLE_ROOMS = {
    "A": {101,102,103,104,105,106,107,202,213,218,303,314,319,403,414,419,503,514,519},
    "D": {102,103,203,216,303,316,403,416},
}
FIRST_FLOOR_LAST_BLOCK = {"A": 109, "D": 105}


def is_single(wing, num):
    return num in SINGLE_ROOMS.get(wing, ())


# Numbered blocks from the published floor plans. Other buildings still have partial coverage.
def planned_addresses():
    for wing, floor, first, last in [
        *((wing, 1, 1, last - 100) for wing, last in FIRST_FLOOR_LAST_BLOCK.items()),
        ("A", 2, 1, 20), ("A", 3, 1, 21), ("A", 4, 1, 21),
        ("A", 5, 1, 21), ("B", 2, 1, 14), ("B", 3, 1, 14),
        ("B", 4, 1, 14), ("B", 5, 1, 14),
        ("D", 2, 1, 16), ("D", 3, 1, 16), ("D", 4, 1, 16),
    ]:
        for block in range(first, last + 1):
            num = floor * 100 + block
            for side in (("",) if is_single(wing, num) else ("a", "b")):
                yield wing, num, side


POLICY_VERSION = "2026-12-21"
BIRTHDAY_CHOICE_VERSION = "2026-12-21"
BIRTHDAY_PHOTO_SQL = """CASE
    WHEN source='profile' THEN share_photo
    WHEN source IN ('telegram','sheet') AND chosen_at IS NULL AND choice_version IS NULL THEN 1
    ELSE 0 END"""
REQUIRE_ROOM_APPROVAL = os.getenv("REQUIRE_ROOM_APPROVAL") == "1"
PLANNED_BLOCKS = {(wing,num) for wing,num,_ in planned_addresses()}
INACTIVE_DAYS = 180
MOSCOW = timezone(timedelta(hours=3))
NEW_YEAR_START = int(datetime(2027,1,1,tzinfo=MOSCOW).timestamp())


def local_day(timestamp):
    return datetime.fromtimestamp(timestamp, MOSCOW).date()


def visitor_key(uid):
    return hmac.digest(TOKEN.encode(), f"usage:{uid}".encode(), "sha256")[:16]


def record_visit(db, uid, kind):
    if DEMO or not TOKEN or type(uid) is not int or uid <= 0:
        return
    try:
        db.execute("""INSERT OR IGNORE INTO daily_visits(day,visitor,kind)
                      SELECT ?,?,? WHERE NOT EXISTS (SELECT 1 FROM testers WHERE telegram_id=?)""",
                   (local_day(time.time()).isoformat(),visitor_key(uid),kind,uid))
    except sqlite3.Error:
        print("Usage counters unavailable",flush=True)


def setup_privacy(db):
    db.execute("""CREATE TABLE IF NOT EXISTS resident_privacy (
        id INTEGER PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE,
        last_open INTEGER NOT NULL, consent_version TEXT, consent_at INTEGER)""")
    db.execute("""CREATE TABLE IF NOT EXISTS block_only_profiles (
        id INTEGER PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE)""")
    # Old registrations get a full semester to return. Never infer consent from migration.
    db.execute("""INSERT OR IGNORE INTO resident_privacy(id,last_open)
                  SELECT id,? FROM people""", (int(time.time()),))
    # Directory membership follows registration. Consent receipts describe explicit actions only.
    db.execute("DROP VIEW IF EXISTS directory_people")
    db.execute("CREATE VIEW directory_people AS SELECT * FROM people")
    if notices_exist(db):
        columns = {r["name"] for r in db.execute("PRAGMA table_info(room_removal_notices)")}
        if "created_at" not in columns:
            db.execute("ALTER TABLE room_removal_notices ADD COLUMN created_at INTEGER")
        db.execute("UPDATE room_removal_notices SET created_at=? WHERE created_at IS NULL",(int(time.time()),))


def notices_exist(db):
    return db.execute("SELECT 1 FROM sqlite_master WHERE name='room_removal_notices' AND type='table'").fetchone()


def expire_profiles(db, now):
    db.execute("DELETE FROM agreement_delivery WHERE (SELECT starts FROM agreement_week WHERE id=1)+604800<=?", (now,))
    if now >= NEW_YEAR_START+86400:
        db.execute("DELETE FROM new_year_delivery")
    db.execute("DELETE FROM daily_visits WHERE day<?", ((local_day(now)-timedelta(days=29)).isoformat(),))
    for row in db.execute("SELECT id FROM resident_privacy WHERE last_open<=?", (now-INACTIVE_DAYS*86400,)):
        db.execute("DELETE FROM daily_visits WHERE visitor=?", (visitor_key(row[0]),))
    db.execute("DELETE FROM room_approvals WHERE expires <= ?", (now,))
    if notices_exist(db):
        db.execute("UPDATE room_removal_notices SET created_at=? WHERE created_at IS NULL",(now,))
        db.execute("DELETE FROM room_removal_notices WHERE created_at<=?",(now-30*86400,))
    db.execute("""DELETE FROM people WHERE id IN
                  (SELECT id FROM resident_privacy WHERE last_open<=?)""",(now-INACTIVE_DAYS*86400,))


class ResidentServer(ThreadingHTTPServer):
    request_queue_size = 64
    next_cleanup = 0

    def service_actions(self):
        super().service_actions()
        if time.monotonic() >= self.next_cleanup:
            try:
                with closing(connect()) as db, db:
                    expire_profiles(db,int(time.time()))
                self.next_cleanup = time.monotonic()+3600
            except sqlite3.Error:
                self.next_cleanup = time.monotonic()+60
                print("Resident cleanup will retry.",flush=True)


def setup():
    with closing(connect()) as db, db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS room_approvals (
          id INTEGER PRIMARY KEY, wing TEXT NOT NULL, num INTEGER NOT NULL,
          side TEXT NOT NULL, expires INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS rooms (
          wing TEXT, num INTEGER, side TEXT, capacity INTEGER NOT NULL,
          PRIMARY KEY (wing,num,side));
        CREATE TABLE IF NOT EXISTS people (
          id INTEGER PRIMARY KEY, name TEXT, username TEXT, photo TEXT,
          wing TEXT, num INTEGER, side TEXT,
          FOREIGN KEY (wing,num,side) REFERENCES rooms);
        """)
        db.executescript("""
        CREATE TABLE IF NOT EXISTS bath_routines (
          resident INTEGER PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE,
          routine TEXT NOT NULL);
        CREATE TRIGGER IF NOT EXISTS bath_move AFTER UPDATE OF wing,num ON people
        WHEN (OLD.wing,OLD.num)!=(NEW.wing,NEW.num) BEGIN
          DELETE FROM bath_routines WHERE resident=OLD.id;
        END;
        CREATE TABLE IF NOT EXISTS activity (
          resident INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
          kind TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, unread TEXT,
          PRIMARY KEY(resident,kind));
        CREATE TABLE IF NOT EXISTS listing_limits (
          resident INTEGER PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE,
          last_attempt INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS daily_visits (
          day TEXT NOT NULL, visitor BLOB NOT NULL, kind TEXT NOT NULL,
          PRIMARY KEY(day,kind,visitor)) WITHOUT ROWID;
        CREATE TABLE IF NOT EXISTS usage_since (
          singleton INTEGER PRIMARY KEY CHECK(singleton=1), day TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS export_limit (
          singleton INTEGER PRIMARY KEY CHECK(singleton=1), last_attempt INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS birthdays (
          id INTEGER PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE,
          day_month TEXT NOT NULL, sent_year INTEGER);
        CREATE TABLE IF NOT EXISTS birthday_group (
          singleton INTEGER PRIMARY KEY CHECK(singleton=1), chat_id INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS residents_room ON people(wing,num,side);
        CREATE INDEX IF NOT EXISTS residents_floor ON people((num/100));
        """)
        db.execute("INSERT OR IGNORE INTO usage_since VALUES (1,?)", (local_day(time.time()).isoformat(),))
        if "share_room" not in {r[1] for r in db.execute("PRAGMA table_info(birthdays)")}:
            db.execute("ALTER TABLE birthdays ADD COLUMN share_room INTEGER NOT NULL DEFAULT 0")
        birthday_columns = {r[1] for r in db.execute("PRAGMA table_info(birthdays)")}
        for column,kind in (("tag","TEXT"),("chosen_at","INTEGER"),("choice_version","TEXT"),
                            ("share_photo","INTEGER NOT NULL DEFAULT 0")):
            if column not in birthday_columns:
                db.execute(f"ALTER TABLE birthdays ADD COLUMN {column} {kind}")
        db.execute("""CREATE TABLE IF NOT EXISTS birthday_candidates (
                      id INTEGER PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE,
                      day_month TEXT NOT NULL, source TEXT NOT NULL, checked_at INTEGER NOT NULL)""")
        db.execute("""CREATE VIEW IF NOT EXISTS birthday_profiles AS
                      SELECT b.*, CASE
                        WHEN b.chosen_at IS NOT NULL AND b.choice_version IS NOT NULL THEN 'profile'
                        WHEN c.source IN ('telegram','sheet') THEN c.source END AS source
                      FROM birthdays b LEFT JOIN birthday_candidates c
                      ON c.id=b.id AND c.day_month=b.day_month""")
        db.execute("""CREATE TRIGGER IF NOT EXISTS birthday_move AFTER UPDATE OF wing,num,side ON people
                   WHEN (OLD.wing,OLD.num,OLD.side)!=(NEW.wing,NEW.num,NEW.side) BEGIN
                     UPDATE birthdays SET share_room=0 WHERE id=NEW.id;
                   END""")
        db.execute("""CREATE TRIGGER IF NOT EXISTS clear_room_approval AFTER DELETE ON people BEGIN
                     DELETE FROM room_approvals WHERE id=OLD.id;
                   END""")
        setup_privacy(db)
        setup_activity(db)
        setup_agreements(db)
        db.execute("""CREATE TABLE IF NOT EXISTS testers (
            username TEXT PRIMARY KEY COLLATE NOCASE,
            telegram_id INTEGER UNIQUE,
            wing TEXT NOT NULL, num INTEGER NOT NULL, side TEXT NOT NULL)""")
        db.execute("""CREATE TABLE IF NOT EXISTS tester_agreements (
            tester_id INTEGER NOT NULL REFERENCES testers(telegram_id) ON DELETE CASCADE,
            area TEXT NOT NULL, topic INTEGER NOT NULL, choices TEXT NOT NULL, prior TEXT,
            revision TEXT NOT NULL, votes TEXT NOT NULL,
            PRIMARY KEY (tester_id,area,topic))""")
        db.execute("UPDATE rooms SET capacity=2 WHERE capacity<2")
        db.execute("UPDATE rooms SET capacity=4 WHERE capacity>4")
        # Capacity reports remain separate, so an unmapped capacity is genuinely unknown.
        db.execute("""CREATE TABLE IF NOT EXISTS floor_plan_rooms (
                      wing TEXT NOT NULL, num INTEGER NOT NULL, side TEXT NOT NULL,
                      PRIMARY KEY (wing,num,side))""")
        db.executemany("INSERT OR IGNORE INTO floor_plan_rooms VALUES (?,?,?)", planned_addresses())
        if DEMO:
            for uid, name, wing, num, side in [
                (2,"Саша Миронова","A",302,"a"), (3,"Миша Ким","A",302,"b"),
                (4,"Лена Орлова","A",410,"a"), (5,"Даниил Волков","B",310,"b")]:
                db.execute("INSERT OR IGNORE INTO rooms VALUES (?,?,?,3)", (wing,num,side))
                db.execute("INSERT OR IGNORE INTO people VALUES (?,?,NULL,NULL,?,?,?)",
                           (uid,name,wing,num,side))


def address(data):
    wing, num, side = (data.get(k) for k in ("wing","num","side"))
    if wing not in ("A","B","C","D","E") or side not in ("a","b") or not re.fullmatch(r"[1-9][0-9]{2,3}", str(num)):
        raise Problem(400, "Проверь корпус, номер блока и букву комнаты.")
    return wing, int(num), side


def registration_key(db,key):
    wing,num,side = key
    if num // 100 == 1 and wing in FIRST_FLOOR_LAST_BLOCK:
        last = FIRST_FLOOR_LAST_BLOCK[wing]
        if not 101 <= num <= last:
            raise Problem(400, f"На первом этаже корпуса {wing} есть блоки с 101 по {last}.")
    elif not (2 <= num // 100 <= 5 and 1 <= num % 100 <= 21):
        raise Problem(400, "Выбери этаж со 2 по 5 и блок с 01 по 21, например 305.")
    if wing in ("A","B","D") and (wing,num) not in PLANNED_BLOCKS:
        raise Problem(400, f"Блока {num} нет на плане корпуса {wing}. Проверь адрес или напиши администратору.")
    if is_single(wing,num):
        existing = db.execute("SELECT side FROM rooms WHERE wing=? AND num=? ORDER BY side LIMIT 1",
                              (wing,num)).fetchone()
        return wing,num,existing["side"] if existing else "a"
    return wing,num,side


def room_capacity(data):
    capacity = data.get("capacity")
    if type(capacity) != int or not 2 <= capacity <= 4:
        raise Problem(400,"Укажи вместимость комнаты от 2 до 4.")
    return capacity


def linked_numbers(num):
    block = num % 100
    if 3 <= num // 100 <= 5 and 1 <= block <= 21:
        return [300 + block, 400 + block, 500 + block]
    return [num]


def room_reports(db, wing, num, side):
    numbers = linked_numbers(num)
    slots = ",".join("?" for _ in numbers)
    return list(db.execute(f"SELECT num,capacity FROM rooms WHERE wing=? AND side=? "
                           f"AND num IN ({slots}) ORDER BY num", (wing, side, *numbers)))


def conflicts(db):
    grouped = {}
    rows = db.execute("""
        SELECT r.wing, r.num, r.side, r.capacity, COUNT(p.id) AS occupied
        FROM rooms r LEFT JOIN people p USING (wing,num,side)
        GROUP BY r.wing,r.num,r.side
        ORDER BY r.wing,r.num,r.side
    """)
    for row in rows:
        numbers = linked_numbers(row["num"])
        if len(numbers) > 1:
            key = row["wing"],numbers[0],row["side"]
            grouped.setdefault(key, []).append(row)
    return [
        dict(wing=wing, num=num, side=side,
             reports=[dict(num=row["num"], capacity=row["capacity"]) for row in rows],
             occupied={row["num"]: row["occupied"] for row in rows})
        for (wing,num,side),rows in grouped.items()
        if len({row["capacity"] for row in rows}) > 1
    ]


# One unread event per section doubles as the durable Telegram queue. Reading
# or replacing it cancels the pending delivery. Old unread markers stay local.
def setup_activity(db):
    columns = {r["name"] for r in db.execute("PRAGMA table_info(activity)")}
    for name, spec in (("event","TEXT"), ("created","INTEGER"), ("due","INTEGER"),
                       ("sent","INTEGER"), ("attempts","INTEGER DEFAULT 0")):
        if name not in columns:
            db.execute(f"ALTER TABLE activity ADD COLUMN {name} {spec}")
    db.execute("""INSERT OR IGNORE INTO activity(resident,kind,enabled)
                  SELECT resident,'block',0 FROM activity WHERE kind='agreement' AND enabled=0""")
    db.execute("CREATE INDEX IF NOT EXISTS activity_delivery ON activity(due) WHERE due IS NOT NULL")
    db.execute("CREATE TABLE IF NOT EXISTS agreement_launch (id INTEGER PRIMARY KEY CHECK(id=1))")
    db.execute("""CREATE TABLE IF NOT EXISTS new_year_2027 (
                  singleton INTEGER PRIMARY KEY CHECK(singleton=1), message_id INTEGER, private_photo TEXT)""")
    db.execute("""CREATE TABLE IF NOT EXISTS new_year_delivery (
                  resident INTEGER PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE,
                  status TEXT NOT NULL DEFAULT 'queued')""")


QUEUE_EVENT = """ON CONFLICT(resident,kind) DO UPDATE SET
    event=excluded.event, unread=excluded.unread, created=excluded.created, attempts=0,
    due=max(excluded.due,coalesce(activity.sent,0)+
        CASE WHEN excluded.event='ready' THEN 0 ELSE 300 END)
    WHERE activity.enabled=1"""


def agreement_topics(area):
    if area == "single":
        return range(7)
    return range(4,7) if area == "block" else range(4)


@lru_cache(maxsize=4)
def week_config(database):
    path = Path(database).with_name(".env.agreement-week.json")
    if not path.exists():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    if not re.fullmatch(r"https://note\.cu\.ru/at/[a-f0-9-]+", data["handbook"]):
        raise ValueError("Invalid handbook link")
    return data


def week_cover():
    return Path(DB).with_name(".env.agreement-week.png").read_bytes()


def week_start():
    launch = week_config(DB).get("launch")
    if not launch:
        return int(time.time())//60*60
    value = datetime.fromisoformat(launch)
    if value.tzinfo is None or value.second or value.microsecond:
        raise ValueError("Expected a time zone and whole minutes for the announcement")
    return int(value.timestamp())


def agreement_week(db):
    start = db.execute("SELECT starts FROM agreement_week WHERE id=1").fetchone()[0]
    end = start + 7*86400
    date = datetime.fromtimestamp(end,MOSCOW)
    month = "января февраля марта апреля мая июня июля августа сентября октября ноября декабря".split()[date.month-1]
    return dict(start=start, end=end, label=f"{date.day} {month}, {date:%H:%M} МСК",
                closed=time.time()>=end, news=bool(week_config(DB).get("post")))


def week_post(period):
    config = week_config(DB)
    return dict(config["post"], handbook=config["handbook"],
                deadline=f'Заполнить соглашение можно до {period["label"]}.',
                after="После этого останется доступ к просмотру.")


def agreement_progress(rows, area, total):
    topics = agreement_topics(area)
    return sum(i in rows and total >= 2 and len(json.loads(rows[i]["votes"])) == total
               for i in topics)


def setup_agreements(db):
    db.execute("""CREATE TABLE IF NOT EXISTS agreement_week (
        id INTEGER PRIMARY KEY CHECK(id=1), starts INTEGER NOT NULL,
        claimed INTEGER, message_id INTEGER, file_id TEXT)""")
    db.execute("INSERT OR IGNORE INTO agreement_week(id,starts) VALUES(1,?)",(week_start(),))
    db.execute("""CREATE TABLE IF NOT EXISTS agreement_delivery (
        resident INTEGER PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'queued')""")
    db.execute("""CREATE TABLE IF NOT EXISTS agreements (
        wing TEXT NOT NULL, num INTEGER NOT NULL, area TEXT NOT NULL,
        topic INTEGER NOT NULL, choices TEXT NOT NULL, prior TEXT,
        revision TEXT NOT NULL, votes TEXT NOT NULL,
        PRIMARY KEY (wing,num,area,topic))""")
    # Keep membership changes atomic, including removals by maintenance tools.
    def affected(alias):
        return (f"wing={alias}.wing AND num={alias}.num AND (area='block' OR "
                f"area={alias}.side OR area='single')")
    for event, condition, changed in [
        ("insert", "", affected("NEW")), ("delete", "", affected("OLD")),
        ("update", "WHEN (OLD.wing,OLD.num,OLD.side)!=(NEW.wing,NEW.num,NEW.side)",
         f"(({affected('OLD')}) != ({affected('NEW')}))"),
    ]:
        actor = "OLD.id" if event=="delete" else "NEW.id"
        departure = ""
        if event in ("delete","update"):
            leaves_block = "1" if event=="delete" else "(OLD.wing,OLD.num)!=(NEW.wing,NEW.num)"
            departure = f"""
            INSERT INTO activity(resident,kind,event,unread,created,due)
            SELECT id,'neighbor','left',hex(randomblob(8)),strftime('%s','now'),strftime('%s','now')+30
            FROM people WHERE wing=OLD.wing AND num=OLD.num AND id!=OLD.id AND {leaves_block}
            {QUEUE_EVENT};"""
        db.execute(f"DROP TRIGGER IF EXISTS agreement_members_{event}")
        db.execute(f"""CREATE TRIGGER agreement_members_{event}
            AFTER {event} ON people {condition} BEGIN
            {departure}
            INSERT INTO activity(resident,kind,event,unread,created,due)
            SELECT p.id,CASE WHEN g.area='block' THEN 'block' ELSE 'agreement' END,
                   'reset',hex(randomblob(8)),strftime('%s','now'),strftime('%s','now')+30
            FROM people p JOIN (
                SELECT DISTINCT wing,num,area FROM agreements WHERE ({changed})
                  AND topic!=7 AND (area='single' OR (area='block')=(topic>=4))
            ) g ON p.wing=g.wing AND p.num=g.num AND (g.area IN ('block','single') OR p.side=g.area)
            WHERE p.id!={actor}
            {QUEUE_EVENT};
            UPDATE agreements SET votes='[]', prior=NULL, revision=hex(randomblob(16))
              WHERE {changed};
            DELETE FROM agreements WHERE ({changed}) AND NOT EXISTS (
              SELECT 1 FROM people p WHERE p.wing=agreements.wing AND p.num=agreements.num
                AND (agreements.area IN ('block','single') OR p.side=agreements.area));
            END""")


AGREEMENT_CHOICE_LIMITS = ((6,4,3),(4,4),(4,3),(6,4),(3,3),(3,3),(4,3),(4,2))
AGREEMENT_TEXT_LIMIT = 500


def agreement_proposal(topic, data):
    if "text" in data:
        text = data["text"]
        if "choices" in data or not isinstance(text,str):
            raise Problem(400,"Проверь свой вариант.")
        text = text.replace("\r\n","\n").replace("\r","\n").strip()
        if not text or len(text) > AGREEMENT_TEXT_LIMIT:
            raise Problem(400,"Напиши свой вариант до 500 символов.")
        if "\0" in text or any(0xD800 <= ord(char) <= 0xDFFF for char in text):
            raise Problem(400,"Проверь символы в своём варианте.")
        return text

    choices = data.get("choices")
    limits = AGREEMENT_CHOICE_LIMITS[topic]
    if (not isinstance(choices,list) or len(choices)!=len(limits) or
            any(type(v)!=int or not 0<=v<n for v,n in zip(choices,limits))):
        raise Problem(400,"Проверь выбранные варианты.")
    if (topic,choices[0]) in {(0,5),(1,2),(1,3),(2,3),(3,3)}:
        return [choices[0]] + [0]*(len(choices)-1)
    return choices


def tester_account(db, user):
    uid, username = user["id"], user.get("username")
    if uid == ADMIN_TELEGRAM_ID:
        return None
    match = """SELECT * FROM testers
               WHERE telegram_id=? OR (telegram_id IS NULL AND username=?)"""
    tester = db.execute(match, (uid, username)).fetchone()
    if tester is None or tester["telegram_id"] is not None:
        return tester
    # The username comes from signed Telegram data. Claim it once, then use the ID.
    with db:
        db.execute("BEGIN IMMEDIATE")
        tester = db.execute(match, (uid, username)).fetchone()
        if tester is not None and tester["telegram_id"] is None:
            if db.execute("SELECT 1 FROM people WHERE id=?", (uid,)).fetchone():
                raise Problem(409, "Аккаунт уже зарегистрирован. Уточни тестовый доступ у администратора.")
            db.execute("UPDATE testers SET telegram_id=? WHERE username=?", (uid, tester["username"]))
            tester = db.execute(match, (uid, username)).fetchone()
    return tester


def agreement_rows(db, wing, num, area, tester_id):
    if tester_id is not None:
        return {r["topic"]:r for r in db.execute("SELECT * FROM tester_agreements WHERE tester_id=? AND area=?",
                                                 (tester_id,area))}
    return {r["topic"]:r for r in db.execute("SELECT * FROM agreements WHERE (wing,num,area)=(?,?,?)",
                                             (wing,num,area))}


def agreement_api(db, data, uid, tester=None):
    db.execute("BEGIN" if data.get("action","list")=="list" else "BEGIN IMMEDIATE")
    if tester is None:
        me = db.execute("SELECT wing,num,side FROM people WHERE id=?", (uid,)).fetchone()
    else:
        me = tester["wing"], tester["num"], tester["side"]
    if not me or list(me) != data.get("address"):
        raise Problem(403, "Адрес изменился. Открой раздел «Соседи» заново.")
    wing, num, side = me
    scope = data.get("scope")
    if scope not in ("room", "block"):
        raise Problem(400, "Выбери комнату или блок.")
    area = "block" if scope == "block" else "single" if is_single(wing,num) else side
    total = db.execute("""SELECT count(*) FROM directory_people WHERE wing=? AND num=?
                          AND (? IN ('block','single') OR side=?)""",(wing,num,area,side)).fetchone()[0]
    tester_id = uid if tester is not None else None
    if tester_id is not None:
        total = 2
    rows = agreement_rows(db, wing, num, area, tester_id)
    topics = () if scope=="block" and is_single(wing,num) else agreement_topics(area)
    kind = "block" if scope == "block" else "agreement"
    action = data.get("action","list")
    week = agreement_week(db)
    if action != "list" and week["closed"]:
        raise Problem(410, f'Приём ответов завершён {week["label"]}. Договорённости можно посмотреть.')
    supports_text = data.get("format") == 2
    legacy_topics = range(4) if scope == "room" else range(4,8)
    if action != "list":
        topic = data.get("topic")
        if (type(topic) != int or topic not in topics or
                (not supports_text and topic not in legacy_topics)):
            raise Problem(400,"Неизвестная тема.")
        if total < 2:
            raise Problem(409,"Подожди, пока зарегистрируется сосед.")
        row = rows.get(topic)
        private = row is not None and "tester_id" in row.keys()
        if data.get("revision") != (row["revision"] if row else None):
            raise Problem(409,"Пункт изменился. Обнови его, чтобы увидеть текущий вариант.")
        if action == "propose":
            values = json.dumps(agreement_proposal(topic,data))
            if not row or values != row["choices"] or (tester_id is not None and not private):
                prior = row["choices"] if row and len(json.loads(row["votes"]))==total else row["prior"] if row else None
                if tester_id is not None:
                    db.execute("""INSERT OR REPLACE INTO tester_agreements
                                  VALUES (?,?,?,?,?,hex(randomblob(16)),?)""",
                               (uid,area,topic,values,prior,json.dumps([uid])))
                else:
                    db.execute("INSERT OR REPLACE INTO agreements VALUES (?,?,?,?,?,?,hex(randomblob(16)),?)",
                               (wing,num,area,topic,values,prior,json.dumps([uid])))
                    record_visit(db,uid,"vote")
                    notify(db,uid,wing,num,area if area in ("a","b") else None,kind,
                           "change" if row else "proposal")
        elif action == "withdraw" and row and tester_id is None:
            votes = set(json.loads(row["votes"]))
            if uid in votes:
                votes.remove(uid)
                db.execute("""UPDATE agreements SET votes=?,revision=hex(randomblob(16))
                              WHERE (wing,num,area,topic)=(?,?,?,?)""",
                           (json.dumps(sorted(votes)),wing,num,area,topic))
                notify(db,uid,wing,num,area if area in ("a","b") else None,kind,"withdraw")
                clear_activity(db,uid,kind)
        elif action == "confirm" and row:
            if tester_id is not None:
                db.execute("""INSERT OR IGNORE INTO tester_agreements
                              VALUES (?,?,?,?,?,hex(randomblob(16)),?)""",
                           (uid,area,topic,row["choices"],row["prior"],json.dumps([uid])))
            else:
                votes = set(json.loads(row["votes"])) | {uid}
                if uid not in json.loads(row["votes"]):
                    record_visit(db,uid,"vote")
                db.execute("""UPDATE agreements SET votes=?,prior=?
                              WHERE (wing,num,area,topic)=(?,?,?,?)""",
                           (json.dumps(sorted(votes)),None if len(votes)==total else row["prior"],
                            wing,num,area,topic))
        else:
            raise Problem(400,"Неизвестное действие.")
        rows = agreement_rows(db, wing, num, area, tester_id)
        if tester_id is None:
            complete = agreement_progress(rows,area,total)==len(topics)
            if not complete and all(
                    uid in json.loads(rows[i]["votes"]) for i in topics if i in rows):
                clear_activity(db,uid,kind)
            if complete and action=="confirm" and uid not in json.loads(row["votes"]):
                notify(db,None,wing,num,area if area in ("a","b") else None,kind,"ready")
    items = {}
    for topic, row in rows.items():
        if not supports_text and topic not in legacy_topics:
            continue
        votes = json.loads(row["votes"])
        proposal = json.loads(row["choices"])
        prior = json.loads(row["prior"]) if row["prior"] else None
        if not supports_text and (isinstance(proposal,str) or isinstance(prior,str)):
            raise Problem(409,"Переоткрой мини-приложение, чтобы увидеть свой вариант.")
        items[topic] = dict(a=proposal, prior=prior, count=len(votes), mine=uid in votes,
                            revision=row["revision"])
        if "tester_id" in row.keys():
            items[topic]["test"] = True
    config = week_config(DB) if not DEMO and tester_id is None else {}
    support = {k:config[k] for k in ("staff","office","handbook")} if config.get("staff") else None
    return dict(total=total,items=items,topics=list(topics),week=week,support=support,
                activity=activity(db,uid) if tester_id is None else {})


def notify(db, uid, wing, num, side, kind, event="joined"):
    now = int(time.time())
    db.execute(f"""INSERT INTO activity(resident,kind,event,unread,created,due)
                   SELECT id,?,?,hex(randomblob(8)),?,? FROM directory_people
                   WHERE wing=? AND num=? AND id IS NOT ? AND (? IS NULL OR side=?)
                   {QUEUE_EVENT}""", (kind,event,now,now+30,wing,num,uid,side,side))


def clear_activity(db, uid, kind=None):
    db.execute("""UPDATE activity SET unread=NULL,event=NULL,due=NULL
                  WHERE resident=? AND (? IS NULL OR kind=?)""",(uid,kind,kind))


def notice_copy(kind, event):
    if kind=="neighbor":
        if event=="left":
            return ("Список соседей изменился", "Кто-то сменил адрес или снялся с регистрации.", "Посмотреть соседей")
        return ("В блоке появился сосед", "Можно познакомиться и написать друг другу в Telegram.", "Посмотреть соседей")
    room = kind=="agreement"
    group = "комнате" if room else "блоке"
    target = "комнаты" if room else "блока"
    if event=="ready":
        return (f"Все в {group} договорились", "Вы подтвердили все пункты. Теперь их можно найти в разделе «Обсуждено».",
                f"Итоги для {target}")
    if event=="withdraw":
        return (f"Пункт для {target} снова обсуждается", "Один из участников отозвал подтверждение.",
                f"Договорённости {target}")
    if event=="launch":
        question = "Во сколько гасим свет? Как согласуем визиты гостей?" if room else "Кто первым идёт в ванную? Как делим полки в холодильнике?"
        return ("Давайте договоримся о быте", question+"\n\nВыбери тему и предложи свой вариант. Итог появится, когда все подтвердят каждый пункт раздела.",
                f"Начать с {target}")
    if event=="reset":
        return (f"Состав {target} изменился", "Предложения сохранились. Теперь их нужно подтвердить заново с теми, кто живёт рядом.",
                f"Договорённости {target}")
    if event=="change":
        return (f"Правка для {target}", "Соседи предложили новую формулировку. Посмотри, подходит ли она тебе.",
                f"Посмотреть правку для {target}")
    return (f"Предложение для {target}", "Соседи ждут твоего ответа. Можно согласиться или предложить свой вариант.",
            f"Обсудить в {group}")


def activity(db, uid):
    result = {}
    closed = agreement_week(db)["closed"]
    for r in db.execute("SELECT * FROM activity WHERE resident=?", (uid,)):
        item = dict(enabled=bool(r["enabled"]), unread=r["unread"])
        if closed and r["kind"] in ("agreement","block") and r["event"]!="ready":
            item["unread"] = None
        if item["unread"] and r["event"]:
            title, _, label = notice_copy(r["kind"],r["event"])
            item.update(event=r["event"],created=r["created"],title=title,label=label)
        result[r["kind"]] = item
    return result


PROFILE_VISIBLE = """(
    NOT EXISTS (SELECT 1 FROM block_only_profiles WHERE id=p.id)
    OR EXISTS (SELECT 1 FROM people viewer
               WHERE viewer.id=:viewer AND (viewer.wing,viewer.num)=(p.wing,p.num))
)"""


def protected_block(db, wing, num):
    return db.execute("""SELECT 1 FROM people JOIN block_only_profiles USING(id)
                         WHERE (wing,num)=(?,?) LIMIT 1""", (wing,num)).fetchone() is not None


def find_people(db, uid, value):
    if not isinstance(value, str) or len(value)>80:
        raise Problem(400, "Проверь поисковый запрос.")
    def fold(text):
        return " ".join((text or "").casefold().replace("ё","е").split())

    query = fold(value)
    link = re.fullmatch(r"(?:https?://)?(?:www\.)?t\.me/([a-z0-9_]+)/?", query)
    handle = query.startswith("@") or bool(link)
    term = link[1] if link else query.removeprefix("@").strip()
    if len(term)<2 or not any(c.isalnum() for c in term):
        return {"people":[]}
    words = term.split()
    db.create_function("fold", 1, fold)
    db.create_function("matches_name", 1, lambda name: all(word in name for word in words))
    rows = db.execute(f"""SELECT p.* FROM directory_people p
                          WHERE {PROFILE_VISIBLE}
                            AND (instr(fold(username),:q) OR (:names AND matches_name(fold(name))))
                          ORDER BY fold(username)=:q DESC, fold(name)=:q DESC, name,id LIMIT 21""",
                      {"viewer":uid,"q":term,"names":not handle}).fetchall()
    return {"people":[dict(r) for r in rows[:20]],"more":len(rows)>20}


# Publication still requires a registered author and explicit confirmation after preview.
MARKET_APPROVED = True


def listing_amount(kind, data):
    """Format validated integer rubles. Older drafts omitted the price mode."""
    if kind == "Отдам":
        return "Бесплатно"
    mode = data.get("priceMode", "to" if kind == "Куплю" else "exact")
    if mode == "negotiable":
        return "По договорённости"
    if mode not in ("exact","from","to","range","bargain") or (mode == "bargain" and kind != "Продам"):
        raise Problem(400, "Выбери вариант цены.")

    def rubles(key):
        value = data.get(key)
        if not isinstance(value,str) or not re.fullmatch(r"[1-9][0-9]{0,6}",value):
            raise Problem(400, "Укажи целую сумму от 1 до 9 999 999 ₽.")
        return int(value)

    price = rubles("price")
    number = f"{price:,}".replace(",", " ")
    if mode == "range":
        upper = rubles("priceMax")
        if upper <= price:
            raise Problem(400, "Верхняя граница должна быть больше нижней.")
        number += "–" + f"{upper:,}".replace(",", " ")
    prefix = {"from":"От ", "to":"До "}.get(mode, "")
    return prefix + number + " ₽" + (", торг" if mode == "bargain" else "")


def publish_listing(db, user, data):
    if not MARKET_APPROVED or DEMO or data.get("confirm") is not True:
        raise Problem(403, "Публикация пока отключена.")
    uid = user["id"]
    db.execute("BEGIN IMMEDIATE")
    me = db.execute("SELECT wing FROM people WHERE id=?", (uid,)).fetchone()
    if not me or me["wing"] != data.get("wing"):
        raise Problem(409, "Проверь свой корпус и открой объявление заново.")
    kind = data.get("kind")
    if kind not in ("Продам","Отдам","Куплю"):
        raise Problem(400, "Выбери тип объявления.")
    fields = {}
    for key, limit in (("title",60),("description",300),("when",50)):
        value = data.get(key,"")
        if not isinstance(value,str) or len(value)>limit:
            raise Problem(400, "Проверь текст объявления.")
        if any(0xD800 <= ord(char) <= 0xDFFF or char == "\0" for char in value):
            raise Problem(400, "Проверь символы в объявлении.")
        if key == "description":
            lines = [" ".join(line.split()) for line in value.replace("\r\n","\n").replace("\r","\n").split("\n")]
            fields[key] = re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()
        else:
            fields[key] = " ".join(value.split())
    if not re.sub(r"[\u200b-\u200f\u2060\ufeff]", "", fields["title"]).strip():
        raise Problem(400, "Добавь название.")
    amount = listing_amount(kind,data)
    photos = data.get("photos",[])
    if not isinstance(photos,list) or len(photos)>10:
        raise Problem(400, "Можно добавить до 10 фото.")
    images = []
    for photo in photos:
        if not isinstance(photo,str) or len(photo)>600000:
            raise Problem(400, "Проверь размер фото.")
        image = base64.b64decode(photo,validate=True)
        if not image.startswith(b"\xff\xd8\xff") or not image.endswith(b"\xff\xd9"):
            raise Problem(400, "Нужно фото JPEG.")
        images.append(image)
    now = int(time.time())
    previous = db.execute("SELECT last_attempt FROM listing_limits WHERE resident=?", (uid,)).fetchone()
    if previous and previous[0]+300 > now:
        wait = previous[0]+300-now
        raise Problem(429,f"Следующее объявление можно отправить через {wait//60}:{wait%60:02d}.")
    db.execute("INSERT OR REPLACE INTO listing_limits VALUES (?,?)",(uid,now))
    # Reserve before network I/O. Never automatically retry an ambiguous Telegram response.
    db.commit()
    import bot
    try:
        sent = bot.send_listing(user,kind,amount,me["wing"] if data.get("showWing") is True else None,
                         fields,images)
    except (OSError,ValueError,bot.HTTPException):
        raise Problem(502,"Проверь топик перед повтором. Telegram не подтвердил публикацию.")
    first = sent[0] if isinstance(sent,list) and sent else sent
    message_id = first.get("message_id") if isinstance(first,dict) else None
    if type(message_id) is int and message_id>0:
        return {"ok":True,"messageId":message_id}
    return {"ok":True}


def bathroom_api(db, uid, data):
    action = data.get("action", "list")
    db.execute("BEGIN" if action == "list" else "BEGIN IMMEDIATE")
    me = db.execute("SELECT wing,num,side FROM people WHERE id=?", (uid,)).fetchone()
    if not me or list(me) != data.get("address"):
        raise Problem(403, "Адрес изменился. Открой приложение заново.")
    wing, num, _ = me
    if action == "routine":
        routine = data.get("routine")
        if routine not in ("morning", "evening", "both", ""):
            raise Problem(400, "Выбери удобное время.")
        if routine:
            db.execute("INSERT OR REPLACE INTO bath_routines VALUES (?,?)", (uid, routine))
        else:
            db.execute("DELETE FROM bath_routines WHERE resident=?", (uid,))
    elif action != "list":
        raise Problem(400, "Неизвестное действие.")

    residents = list(db.execute("""SELECT p.id,p.name,r.routine FROM people p
                                   LEFT JOIN bath_routines r ON p.id=r.resident
                                   WHERE p.wing=? AND p.num=? ORDER BY p.name,p.id""", (wing, num)))
    routines = [dict(name=r["name"], routine=r["routine"], mine=r["id"]==uid)
                for r in residents if r["routine"]]
    area = "single" if is_single(wing, num) else "block"
    row = agreement_rows(db, wing, num, area, None).get(4)
    rule = None
    if row:
        accepted = len(residents) >= 2 and len(json.loads(row["votes"])) == len(residents)
        value = row["choices"] if accepted else row["prior"]
        rule = dict(accepted=json.loads(value) if value else None, pending=not accepted)
    return dict(routines=routines, rule=rule,week=agreement_week(db))


TOPIC_NAMES = ("Тишина и свет", "Гости в комнате", "Личные вещи", "Проветривание",
               "Ванная", "Посуда", "Продукты")
PROGRESS_LABELS = {"full":"Все 7", "partial":"Часть тем", "none":"Нет подтверждений", "alone":"Нет соседей"}
ANSWER_LABELS = {"agreed":"Согласовано всеми", "voted":"Подтверждено лично", "pending":"Ждём ответа",
                 "empty":"Нет предложения", "alone":"Нет соседей"}
REPORTS = {"all":"Полный отчёт", "summary":"Сводка", "people":"Жильцы", "groups":"Комнаты и блоки",
           "topics":"Темы", "wings":"Корпуса", "days":"По дням"}


def stats_filters(data):
    filters = data.get("filters", {})
    if not isinstance(filters, dict) or set(filters)-{"wing","floor","status","topic","answer","query"}:
        raise Problem(400, "Проверь фильтры отчёта.")
    wing, floor = filters.get("wing",""), filters.get("floor",0)
    status, query = filters.get("status",""), filters.get("query","")
    topic, answer = filters.get("topic",-1), filters.get("answer","")
    if (wing not in ("","A","B","C","D","E") or type(floor) is not int or floor not in range(6)
            or not isinstance(query,str) or len(query)>120 or any(0xd800<=ord(c)<=0xdfff for c in query)
            or status not in ("","waiting","agreed","available",*PROGRESS_LABELS)
            or type(topic) is not int or not -1<=topic<len(TOPIC_NAMES)
            or answer not in ("","confirmed",*ANSWER_LABELS) or (answer and topic<0)):
        raise Problem(400, "Проверь фильтры отчёта.")
    return dict(wing=wing,floor=floor,status=status,topic=topic,answer=answer,query=query.strip())


def matches_progress(person, filters):
    status, answers = filters["status"], person["answers"]
    if status=="waiting" and "pending" not in answers:
        return False
    if status=="agreed" and person["agreed"]!=len(TOPIC_NAMES):
        return False
    if status=="available" and not (0<person["votes"]==person["eligible"]):
        return False
    if status in PROGRESS_LABELS and person["status"]!=status:
        return False
    if filters["topic"]>=0 and filters["answer"]:
        value = answers[filters["topic"]]
        if filters["answer"]=="confirmed":
            if value not in ("agreed","voted"):
                return False
        elif value!=filters["answer"]:
            return False
    query = filters["query"].lower().replace("ё","е")
    name = f'{person["name"]} {person["id"]} @{person["username"] or ""}'.lower().replace("ё","е")
    address = re.sub(r"[\s.·-]","",query).translate(str.maketrans("авсдеб","abcdeb"))
    return query in name or bool(address and address in (person["wing"]+person["room"]).lower())


def admin_statistics(db, data, uid):
    filters = stats_filters(data)
    wing, floor = filters["wing"], filters["floor"]
    now = int(time.time())
    today = local_day(now)
    first = today-timedelta(days=29)
    db.execute("BEGIN")
    since = max(first.isoformat(), db.execute("SELECT day FROM usage_since").fetchone()[0])
    days = {}
    for i in range(30):
        day = (first+timedelta(days=i)).isoformat()
        known = day>=since and not (wing or floor)
        default = 0 if known else None
        days[day] = dict(day=day, registrations=0, start=default, app=default, vote=default)
    reach = None
    if not (wing or floor):
        week = max(since,(today-timedelta(days=6)).isoformat())
        visits = {"app":set(),"start":set(),"vote":set()}
        recent = {k:set() for k in visits}
        for day,visitor,kind in db.execute("SELECT day,visitor,kind FROM daily_visits WHERE day BETWEEN ? AND ?",
                                           (since,today.isoformat())):
            if kind not in visits:
                continue
            visits[kind].add(visitor)
            if day>=week:
                recent[kind].add(visitor)
            days[day][kind] += 1
        def audience(period, start):
            return dict(since=start, start=len(period["start"]), app=len(period["app"]),
                        vote=len(period["vote"]), unique=len(set().union(*period.values())))
        reach = audience(visits,since)
        reach["week"] = audience(recent,week)

    people, members, wings = [], {}, {}
    totals = dict(total=0, full=0, partial=0, none=0, alone=0, active=0, agreed=0,
                  waiting=0, available=0, unknown=0, rooms=0, blocks=0, readyRooms=0, readyBlocks=0)
    rows = db.execute(f"""SELECT p.id,p.name,p.username,p.wing,p.num,p.side,r.consent_at,
                                 {PROFILE_VISIBLE} AS visible
                          FROM people p LEFT JOIN resident_privacy r ON p.id=r.id
                          WHERE (:wing='' OR p.wing=:wing) AND (:floor=0 OR p.num/100=:floor)
                            AND NOT EXISTS (SELECT 1 FROM testers WHERE telegram_id=p.id)
                          ORDER BY p.wing,p.num,p.side,p.name,p.id""",
                      {"viewer":uid,"wing":wing,"floor":floor})
    visible_ids = set()
    for uid,name,username,w,num,side,joined,visible in rows:
        if visible:
            visible_ids.add(uid)
        single = is_single(w,num)
        room = str(num)+("" if single else side)
        person = dict(id=uid,name=name,username=username,wing=w,room=room,answers=["alone"]*len(TOPIC_NAMES))
        people.append(person)
        for area in (("single",) if single else (side,"block")):
            members.setdefault((w,num,area),{})[uid] = person
        if joined is None:
            totals["unknown"] += 1
        else:
            day = local_day(joined).isoformat()
            if day in days:
                days[day]["registrations"] += 1

    # Only current votes are needed. Neither version of a private proposal is read.
    votes = {(w,num,area,topic):set(json.loads(raw)) for w,num,area,topic,raw in db.execute(
        """SELECT wing,num,area,topic,votes FROM agreements
           WHERE (?='' OR wing=?) AND (?=0 OR num/100=?)""",(wing,wing,floor,floor))}
    db.commit()

    topics = [dict(title=name, eligible=0, votes=0, pending=0, groups=0, started=0, agreed=0)
              for name in TOPIC_NAMES]
    groups = []
    for (w,num,area), residents in members.items():
        block = area=="block"
        size = len(residents)
        ids = agreement_topics(area)
        row = dict(wing=w,room=str(num)+(area if area in ("a","b") else ""),
                   kind="Блок" if block else "Комната", size=size, total=len(ids),
                   started=0, agreed=0, counts=[None]*len(TOPIC_NAMES))
        for i in ids:
            confirmed = votes.get((w,num,area,i))
            if size<2:
                row["counts"][i] = "Нет соседей"
                continue
            t = topics[i]
            t["groups"] += 1
            t["eligible"] += size
            if confirmed is None:
                row["counts"][i] = "Нет предложения"
                for person in residents.values():
                    person["answers"][i] = "empty"
                continue
            count = len(confirmed.intersection(residents))
            done = count==size
            row["counts"][i] = f"{count} из {size}"
            row["started"] += 1
            row["agreed"] += int(done)
            t["started"] += 1
            t["agreed"] += int(done)
            t["votes"] += count
            t["pending"] += size-count
            for uid,person in residents.items():
                person["answers"][i] = "agreed" if done else "voted" if uid in confirmed else "pending"
        groups.append(row)
        totals["blocks" if block else "rooms"] += 1
        totals["readyBlocks" if block else "readyRooms"] += int(row["agreed"]==row["total"])

    for p in people:
        answers = p["answers"]
        p["eligible"] = len(answers)-answers.count("alone")
        p["agreed"] = answers.count("agreed")
        p["votes"] = p["agreed"]+answers.count("voted")
        p["status"] = ("full" if p["votes"]==len(answers) else "partial" if p["votes"] else
                       "none" if p["eligible"] else "alone")
        w = wings.setdefault(p["wing"],dict(wing=p["wing"],total=0,full=0,partial=0,none=0,alone=0,
                                            active=0,agreed=0,waiting=0,available=0))
        for summary in (w,totals):
            summary["total"] += 1
            summary[p["status"]] += 1
            summary["active"] += int(p["votes"]>0)
            summary["waiting"] += int("pending" in answers)
            summary["agreed"] += int(p["agreed"]==len(answers))
            summary["available"] += int(0<p["eligible"]==p["votes"])
    return dict(at=now, filters=filters, summary=totals, topics=topics, groups=groups,week=agreement_week(db),
                people=[p for p in people if p["id"] in visible_ids and matches_progress(p,filters)], wings=list(wings.values()),
                days=list(days.values()), reach=reach, answers=ANSWER_LABELS, statuses=PROGRESS_LABELS)


def admin_report(db, data, uid):
    if DEMO or uid!=ADMIN_TELEGRAM_ID or uid<=0:
        raise Problem(403, "Выгрузка доступна только администратору.")
    fmt, section = data.get("format"), data.get("section")
    if (data.get("confirm") is not True or set(data)-{"filters","confirm","section","format"}
            or fmt not in ("xlsx","csv") or not isinstance(section,str) or section not in REPORTS
            or (fmt=="xlsx") != (section=="all")):
        raise Problem(400, "Выбери формат и состав отчёта.")
    stats_filters(data)
    db.execute("BEGIN IMMEDIATE")
    if not db.execute("SELECT 1 FROM people WHERE id=?", (uid,)).fetchone():
        raise Problem(403, "Сначала заверши регистрацию.")
    now = int(time.time())
    previous = db.execute("SELECT last_attempt FROM export_limit").fetchone()
    if previous and now<previous[0]+10:
        raise Problem(429,"Недавно уже запрашивали файл. Повтори через несколько секунд.")
    db.execute("INSERT OR REPLACE INTO export_limit VALUES (1,?)",(now,))
    db.commit()
    stats = admin_statistics(db,data,uid)
    import bot
    try:
        bot.send_report(uid,stats,fmt,section)
    except bot.HTTPError as error:
        if error.code in (400,403):
            raise Problem(403,"Открой личный чат с ботом, нажми /start и повтори отправку.")
        if error.code==429:
            raise Problem(429,"Telegram ограничил отправку. Попробуй позже.")
        raise Problem(502,"Telegram не подтвердил отправку. Проверь личный чат с ботом.")
    except (OSError,ValueError,bot.HTTPException):
        raise Problem(502,"Отправка не подтверждена. Проверь личный чат с ботом перед повтором.")
    return {"ok":True}


def api(db, route, data, user):
    uid = user["id"]
    tester = tester_account(db, user)
    if tester is not None and route not in ("state", "browse", "residents", "agreements"):
        raise Problem(403, "В тестовом режиме доступны планы и личные примеры договорённостей.")
    if tester is not None and route=="residents":
        return {"people":[]}
    if tester is not None and route=="browse":
        return {"rooms":[dict(num=num,side=side,capacity=None,occupied=0,preview=[])
                         for wing,num,side in planned_addresses() if wing==data.get("wing")]}
    if route == "remove-profile":
        db.execute("BEGIN IMMEDIATE")
        db.execute("DELETE FROM daily_visits WHERE visitor=?", (visitor_key(uid),))
        db.execute("DELETE FROM room_approvals WHERE id=?",(uid,))
        db.execute("DELETE FROM people WHERE id=?",(uid,))
        if notices_exist(db):
            db.execute("DELETE FROM room_removal_notices WHERE id=?",(uid,))
        return {"me":None,"neighbors":[]}
    registered = tester is None and db.execute("SELECT 1 FROM people WHERE id=?", (uid,)).fetchone()
    if tester is None and not registered and route not in ("join","lookup","state"):
        raise Problem(403,"Сначала заверши регистрацию.")
    if route == "bathroom":
        return bathroom_api(db,uid,data)
    if route == "find-people":
        return find_people(db,uid,data.get("query"))
    if route == "market":
        return publish_listing(db,user,data)
    if route == "activity":
        if not data:
            return activity(db,uid)
        db.execute("BEGIN IMMEDIATE")
        if not db.execute("SELECT 1 FROM people WHERE id=?", (uid,)).fetchone():
            raise Problem(403,"Сначала заверши регистрацию.")
        kind = data.get("kind")
        if kind not in ("neighbor","agreement","block","telegram"):
            raise Problem(400,"Неизвестное событие.")
        if type(data.get("enabled")) is bool:
            kinds = ("agreement","block") if kind in ("agreement","block") else (kind,)
            for key in kinds:
                db.execute("""INSERT INTO activity(resident,kind,enabled) VALUES (?,?,?)
                              ON CONFLICT(resident,kind) DO UPDATE SET enabled=excluded.enabled""",
                           (uid,key,data["enabled"]))
                if key=="telegram":
                    db.execute("UPDATE activity SET due=NULL WHERE resident=?",(uid,))
                elif not data["enabled"]:
                    clear_activity(db,uid,key)
        elif isinstance(data.get("read"),str):
            db.execute("""UPDATE activity SET unread=NULL,event=NULL,due=NULL
                          WHERE resident=? AND kind=? AND unread=?""",(uid,kind,data["read"]))
        else:
            raise Problem(400,"Выбери действие.")
        return activity(db,uid)
    if route == "birthday":
        tag = None
        share_room = False
        share_photo = False
        value = data.get("birthday")
        db.execute("BEGIN IMMEDIATE")
        if not db.execute("SELECT 1 FROM people WHERE id=?", (uid,)).fetchone():
            raise Problem(403,"Сначала заверши регистрацию.")
        if value == "":
            db.execute("DELETE FROM birthdays WHERE id=?", (uid,))
            db.execute("DELETE FROM birthday_candidates WHERE id=?", (uid,))
        else:
            if not isinstance(value,str) or not re.fullmatch(r"[0-9]{2}\.[0-9]{2}",value):
                raise Problem(400,"Введи день и месяц в формате ДД.ММ.")
            try:
                date(2000,int(value[3:]),int(value[:2]))
            except ValueError:
                raise Problem(400,"Такой даты нет. Проверь день и месяц.")
            share_room = data.get("shareRoom") is True
            share_photo = data.get("sharePhoto") is True
            tag = user.get("username") if data.get("shareTag") is True else None
            if share_room:
                saved = db.execute("SELECT wing,num,side FROM people WHERE id=?",(uid,)).fetchone()
                if list(saved)!=data.get("address"):
                    raise Problem(409,"Комната изменилась. Открой профиль заново.")
            db.execute("""INSERT INTO birthdays(id,day_month,share_room,tag,chosen_at,choice_version,share_photo)
                          VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
                          day_month=excluded.day_month, share_room=excluded.share_room, tag=excluded.tag,
                          chosen_at=excluded.chosen_at,choice_version=excluded.choice_version,
                          share_photo=excluded.share_photo""",
                       (uid,value,int(share_room),tag,int(time.time()),BIRTHDAY_CHOICE_VERSION,int(share_photo)))
        return {"birthday":value,"birthdaySource":"profile" if value else None,
                "shareRoom":share_room,"shareTag":bool(tag),"sharePhoto":share_photo}
    if route == "agreements":
        return agreement_api(db, data, uid, tester)
    if route == "agreement-news":
        week = agreement_week(db)
        if DEMO or not week["news"] or time.time()<week["start"] or week["closed"]:
            raise Problem(404, "Объявление недоступно.")
        return dict(week_post(week),cover=base64.b64encode(week_cover()).decode("ascii"))
    if route in ("admin-list", "admin-stats", "admin-export", "evict", "resolve-capacity","approve-room"):
        if uid != ADMIN_TELEGRAM_ID or uid<=0 or DEMO:
            raise Problem(403, "Доступно только администратору.")
        if route == "admin-stats":
            return admin_statistics(db,data,uid)
        if route == "admin-export":
            return admin_report(db,data,uid)
        if route == "approve-room":
            target = data.get("id")
            if type(target) is not int or not 0 < target < 2**53 or target==uid:
                raise Problem(400, "Проверь ID и режим подтверждения адреса.")
            db.execute("BEGIN IMMEDIATE")
            key = registration_key(db,address(data))
            if not (REQUIRE_ROOM_APPROVAL or protected_block(db,*key[:2])):
                raise Problem(400, "Для этого адреса подтверждение не требуется.")
            if data.get("revoke") is True:
                revoked = db.execute("DELETE FROM room_approvals WHERE id=? AND (wing,num,side)=(?,?,?)", (target,*key))
                if not revoked.rowcount:
                    raise Problem(409, "Нет разрешения для этого ID и адреса.")
            else:
                db.execute("INSERT OR REPLACE INTO room_approvals VALUES(?,?,?,?,?)",
                           (target,*key,int(time.time())+86400))
            return {"ok":True}
        if route == "resolve-capacity":
            key = address(data)
            capacity = room_capacity(data)
            db.execute("BEGIN IMMEDIATE")
            reports = room_reports(db, *key)
            if ([dict(r) for r in reports] != data.get("reports")
                    or len({r["capacity"] for r in reports}) < 2):
                raise Problem(409, "Данные изменились. Открой управление жильцами заново.")
            db.executemany("UPDATE rooms SET capacity=? WHERE wing=? AND num=? AND side=?",
                           [(capacity,key[0],r["num"],key[2]) for r in reports])
            return {"conflicts": conflicts(db)}
        if route == "evict":
            room = address(data)
            target = data.get("id")
            if type(target) is not int:
                raise Problem(400, "Некорректный жилец.")
            removed = db.execute("DELETE FROM people WHERE id=? AND (wing,num,side)=(?,?,?)",
                                 (target, *room))
            if not removed.rowcount:
                raise Problem(409, "Жилец уже покинул эту комнату.")
            db.execute("DELETE FROM daily_visits WHERE visitor=?", (visitor_key(target),))
            return {"ok": True}
        rows = db.execute(f"""SELECT id,name,wing,num,side FROM people p
                              WHERE {PROFILE_VISIBLE} ORDER BY wing,num,side,name,id""", {"viewer":uid})
        approvals = REQUIRE_ROOM_APPROVAL or bool(db.execute("SELECT 1 FROM block_only_profiles LIMIT 1").fetchone())
        return {"people":[dict(row) for row in rows],"conflicts":conflicts(db),"approvals":approvals}
    name = " ".join(filter(None, [user["first_name"], user.get("last_name")]))
    profile = (name, user.get("username"), user.get("photo_url"))
    if route in ("browse","residents"):
        if tester is None and not db.execute("SELECT 1 FROM people WHERE id=?", (uid,)).fetchone():
            raise Problem(403,"Сначала укажи свою комнату.")
        if route == "residents":
            wing, num = data.get("wing"), data.get("num")
            if data.get("side") == "" and isinstance(wing,str) and type(num) is int and is_single(wing,num):
                location = "p.wing=:wing AND p.num=:num"
                side = ""
            else:
                wing,num,side = address(data)
                location = "(p.wing,p.num,p.side)=(:wing,:num,:side)"
            rows = db.execute(f"""SELECT p.* FROM directory_people p
                                  WHERE {location} AND {PROFILE_VISIBLE} ORDER BY name,id""",
                              {"viewer":uid,"wing":wing,"num":num,"side":side})
            return {"people":[dict(r) for r in rows]}
        wing = data.get("wing")
        if wing not in ("A","B","C","D","E"):
            raise Problem(400,"Выбери корпус.")
        rows = db.execute(f"""SELECT r.num,r.side,r.capacity,p.id IS NOT NULL AS occupied,
                                    CASE WHEN {PROFILE_VISIBLE} THEN p.id END AS id,
                                    CASE WHEN {PROFILE_VISIBLE} THEN p.name END AS name,
                                    CASE WHEN {PROFILE_VISIBLE} THEN p.photo END AS photo
                             FROM rooms r LEFT JOIN directory_people p USING(wing,num,side)
                             WHERE r.wing=:wing AND (
                                 (r.num BETWEEN 101 AND 199 AND EXISTS (
                                     SELECT 1 FROM floor_plan_rooms f WHERE f.wing=r.wing AND f.num=r.num
                                 )) OR
                                 r.num BETWEEN 201 AND 221 OR
                                 r.num BETWEEN 301 AND 321 OR
                                 r.num BETWEEN 401 AND 421 OR
                                 r.num BETWEEN 501 AND 521
                             )
                             ORDER BY r.num,r.side,name,id""",{"viewer":uid,"wing":wing})
        rooms = {}
        for row in rows:
            key = row["num"], row["side"]
            if key not in rooms:
                rooms[key] = dict(num=row["num"], side=row["side"], capacity=row["capacity"],
                                  occupied=0, preview=[])
            room = rooms[key]
            room["occupied"] += row["occupied"]
            if row["id"] is not None and len(room["preview"]) < 3:
                room["preview"].append({k:row[k] for k in ("id","name","photo")})
        linked_capacities = {}
        for (num,side),room in rooms.items():
            group = tuple(linked_numbers(num)),side
            linked_capacities.setdefault(group,set()).add(room["capacity"])
        # A linked room can tell us the capacity of an address on the plan.
        # It cannot establish that an extra floor exists (e.g. D5).
        for num, side in db.execute("SELECT num,side FROM floor_plan_rooms WHERE wing=?", (wing,)):
            aliases = (side,) if side else ("a","b")
            for alias in aliases:
                sizes = linked_capacities.get((tuple(linked_numbers(num)),alias))
                if sizes and len(sizes) == 1:
                    rooms.setdefault((num,alias), dict(num=num,side=alias,capacity=next(iter(sizes)),
                                                      occupied=0,preview=[]))
            if side == "":
                aliases = [rooms.pop((num,s)) for s in ("a","b") if (num,s) in rooms]
                capacities = {r["capacity"] for r in aliases}
                rooms[num,side] = dict(num=num, side=side,
                                       capacity=next(iter(capacities)) if len(capacities)==1 else None,
                                       occupied=sum(r["occupied"] for r in aliases),
                                       preview=[p for r in aliases for p in r["preview"]][:3])
            else:
                rooms.setdefault((num,side), dict(num=num, side=side, capacity=None, occupied=0, preview=[]))
        return {"rooms":[rooms[key] for key in sorted(rooms)]}
    if route in ("join","resize"):
        db.execute("BEGIN IMMEDIATE")
        if route == "join" and db.execute("SELECT 1 FROM testers WHERE telegram_id=?", (uid,)).fetchone():
            raise Problem(403, "Для тебя уже назначена тестовая комната.")
    if route in ("lookup","join"):
        key = address(data)
        if route == "join":
            # Recheck under the write lock so a concurrent deletion cannot recreate a profile.
            registered = db.execute("SELECT 1 FROM people WHERE id=?", (uid,)).fetchone()
            if not registered and data.get("consent") != POLICY_VERSION:
                raise Problem(400,"Для регистрации подтверди согласие на обработку данных.")
        wing, num, side = key
        key = registration_key(db,key)
        previous = db.execute("SELECT wing,num,side FROM people WHERE id=?", (uid,)).fetchone()
        moving = not previous or tuple(previous) != key
        changing_block = not previous or tuple(previous)[:2] != key[:2]
        if (REQUIRE_ROOM_APPROVAL and moving and uid!=ADMIN_TELEGRAM_ID
                or changing_block and protected_block(db,*key[:2])):
            allowed = db.execute("""SELECT 1 FROM room_approvals WHERE id=? AND (wing,num,side)=(?,?,?)
                                    AND expires>?""", (uid,*key,int(time.time()))).fetchone()
            if not allowed:
                raise Problem(403, f"Нужно подтверждение адреса. Напиши администратору. Твой ID — {uid}.")
            if route=="join":
                db.execute("DELETE FROM room_approvals WHERE id=?",(uid,))
        room = db.execute("SELECT capacity FROM rooms WHERE (wing,num,side)=(?,?,?)", key).fetchone()
        sizes = {r["capacity"] for r in room_reports(db, *key)}
        inherited = next(iter(sizes)) if len(sizes) == 1 else None
        if route == "lookup":
            return {"capacity":room[0] if room else inherited}
        if not room:
            capacity = room_capacity(data) if data.get("capacity") or inherited is None else inherited
            db.execute("INSERT INTO rooms VALUES (?,?,?,?)", (*key,capacity))
        old_address = previous
        if old_address and tuple(old_address) != key:
            if tuple(old_address)[:2]==key[:2]:
                clear_activity(db,uid,"agreement")
            else:
                clear_activity(db,uid)
        db.execute("""INSERT INTO people VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
                    wing=excluded.wing,num=excluded.num,side=excluded.side""", (uid,*profile,*key))
        if not old_address or tuple(old_address)[:2] != key[:2]:
            notify(db,uid,wing,num,None,"neighbor")
        if not registered:
            now = int(time.time())
            db.execute("INSERT INTO activity(resident,kind,enabled) VALUES (?,'telegram',0)", (uid,))
            db.execute("INSERT INTO resident_privacy(id,last_open,consent_version,consent_at) VALUES (?,?,?,?)",
                       (uid,now,POLICY_VERSION,now))
    elif route == "resize":
        key = address(data)
        resident = db.execute("SELECT 1 FROM people WHERE id=? AND (wing,num,side)=(?,?,?)", (uid,*key)).fetchone()
        if not resident:
            raise Problem(403,"Можно изменить вместимость только своей комнаты.")
        capacity = room_capacity(data)
        reports = room_reports(db,*key)
        if len({r["capacity"] for r in reports}) > 1:
            raise Problem(409, "Вместимость уточняет администратор.")
        db.execute("UPDATE rooms SET capacity=? WHERE wing=? AND num=? AND side=?", (capacity,*key))

    elif route != "state":
        raise Problem(404,"Страница не найдена.")
    if tester is not None:
        wing, num, side = tester["wing"], tester["num"], tester["side"]
        me = dict(id=uid, name=name, username=profile[1], photo=profile[2],
                  wing=wing, num=num, side=side, capacity=None)
        return resident_state(db, uid, me, tester_id=uid)
    if route=="state":
        record_visit(db,uid,"app")
    if registered and route in ("state","join"):
        db.execute("UPDATE resident_privacy SET last_open=? WHERE id=?",(int(time.time()),uid))
    old = db.execute("SELECT name,username,photo FROM people WHERE id=?", (uid,)).fetchone()
    if old and tuple(old) != profile:
        db.execute("UPDATE people SET name=?,username=?,photo=? WHERE id=?", (*profile,uid))
    me = db.execute("SELECT * FROM people JOIN rooms USING (wing,num,side) WHERE id=?", (uid,)).fetchone()
    if not me:
        result = {"me":None,"neighbors":[]}
        if route == "state" and db.execute("SELECT 1 FROM sqlite_master WHERE type='table' "
                                           "AND name='room_removal_notices'").fetchone():
            notice = db.execute("SELECT wing,num,side FROM room_removal_notices "
                                "WHERE id=? AND status!='sent' ORDER BY rowid DESC LIMIT 1", (uid,)).fetchone()
            if notice:
                result["removedRoom"] = dict(notice)
        return result
    return resident_state(db, uid, me)


def resident_state(db, uid, me, tester_id=None):
    wing, num, side = me["wing"], me["num"], me["side"]
    single = is_single(wing, num)
    rows = [] if tester_id is not None else db.execute(
        f"""SELECT p.* FROM directory_people p
            WHERE p.id!=:viewer AND p.wing=:wing AND p.num/100=:floor AND {PROFILE_VISIBLE}
            ORDER BY name,id""", {"viewer":uid,"wing":wing,"floor":num//100})
    pending = {}
    count = {}
    progress = {}
    for scope, area in (("room", "single" if single else side), ("block", "block")):
        items = agreement_rows(db, wing, num, area, tester_id)
        topics = agreement_topics(area) if not (single and scope=="block") else ()
        active = [items[i] for i in topics if i in items]
        count[scope] = len(items)
        pending[scope] = sum(uid not in json.loads(item["votes"]) for item in active)
        total = db.execute("""SELECT count(*) FROM people WHERE wing=? AND num=?
                              AND (? IN ('block','single') OR side=?)""",(wing,num,area,side)).fetchone()[0]
        if tester_id is not None:
            total = 2
        progress[scope] = dict(done=agreement_progress(items,area,total) if topics else 0,
                               total=len(topics), started=len(active))
    birthday = tester_id is None and db.execute(
        f"SELECT *, {BIRTHDAY_PHOTO_SQL} AS show_photo FROM birthday_profiles WHERE id=?", (uid,)).fetchone()
    chosen = birthday and birthday["source"]=="profile"
    return dict(activity=activity(db,uid) if tester_id is None else {},
                marketEnabled=MARKET_APPROVED and not DEMO and tester_id is None,
                shareTag=bool(chosen and birthday["tag"] and birthday["tag"]==me["username"]),
                shareRoom=bool(chosen and birthday["share_room"]), sharePhoto=bool(birthday and birthday["show_photo"]),
                birthday=birthday["day_month"] if birthday else "", birthdaySource=birthday["source"] if birthday else None,
                agreementCount=count, agreementPending=pending,
                agreementProgress=progress,week=agreement_week(db),
                me=dict(me,single=single), neighbors=[dict(row) for row in rows], tester=tester_id is not None)



def load_assets():
    root = ROOT / "static"
    assets = {
        "/"+name: ((root/name).read_bytes(), mime)
        for names,mime in [
            (("app.js","admin.js","sky.js","market.js","map.js","agreements.js","bathroom.js","telegram-web-app.js"),"text/javascript"),
            (("disk-day.webp","disk-night.webp"),"image/webp"),
            (("style.css","admin.css","map.css","agreements.css","bathroom.css"),"text/css"),
        ]
        for name in names
    }
    page = (root/"index.html").read_text()
    for path,(body,_) in list(assets.items()):
        fingerprint = hashlib.sha256(body).hexdigest()[:12]
        url = path.replace(".", "."+fingerprint+".")
        page = page.replace('"'+path+'"', '"'+url+'"')
        assets[url] = assets[path]
    for subset in ("cyrillic", "latin"):
        filename = f"fonts/onest-{subset}.5-3-2.woff2"
        assets["/" + filename] = ((root/filename).read_bytes(), "font/woff2")
    assets["/fonts/OFL.txt"] = ((root/"fonts/OFL.txt").read_bytes(), "text/plain")
    assets["/consent"] = ((root/"consent.html").read_bytes(),"text/html")
    assets["/rules"] = ((root/"rules.html").read_bytes(),"text/html")
    assets["/privacy"] = ((root/"privacy.html").read_bytes(),"text/html")
    assets["/"] = (page.encode(),"text/html")
    return assets


ASSETS = load_assets()
# Both URLs for an asset share the same immutable bytes. Compress once at startup.
GZIP_ASSETS = {body: gzip.compress(body, mtime=0)
               for body in {data for data, mime in ASSETS.values() if mime in ("text/javascript", "text/css")}}


STARTUP_EVENTS = {
    "page_js", "scripts_timeout", "sdk_missing", "init_data_missing", "state_start",
    "state_timeout", "state_failed", "render_failed", "preview_ready", "ui_ready",
}
STARTUP_ID = re.compile(r"[0-9a-f]{12}")

WEATHER_URL = ("https://api.open-meteo.com/v1/forecast?latitude=55.837&longitude=37.634"
               "&current=temperature_2m,weather_code,cloud_cover&timeformat=unixtime")


class CampusWeather:
    def __init__(self):
        self.lock = threading.Lock()
        self.retry_at = 0
        self.sample = None

    def read(self, now):
        with urlopen(WEATHER_URL, timeout=3) as response:
            data = json.loads(response.read(16384))["current"]
        stamp, temp = data["time"], data["temperature_2m"]
        code, cover = data["weather_code"], data["cloud_cover"]
        if (type(stamp) is not int or not now-2700 < stamp <= now+300
                or type(temp) not in (int,float) or not -70 <= temp <= 60
                or type(code) is not int or not 0 <= code <= 99
                or type(cover) not in (int,float) or not 0 <= cover <= 100):
            raise ValueError("Invalid campus weather")
        return dict(time=stamp, temperature=round(temp,1), code=code, clouds=round(cover))

    def current(self):
        if os.getenv("CAMPUS_WEATHER") == "0":
            return {}
        with self.lock:
            now = int(time.time())
            if now >= self.retry_at:
                try:
                    self.sample = self.read(now)
                    self.retry_at = now + 900
                except (OSError, ValueError, TypeError, KeyError, http.client.HTTPException):
                    self.retry_at = now + 120
            if self.sample and now < self.sample["time"] + 2700:
                return self.sample
            return {}


campus_weather = CampusWeather()


def log_startup(launch, event):
    print(f"miniapp_startup launch={launch} event={event}", flush=True)


class Handler(BaseHTTPRequestHandler):
    def reply(self, status, body, mime="application/json", cache="no-store"):
        if self.path == "/api/state":
            launch = self.headers.get("X-Launch-Id", "")
            if STARTUP_ID.fullmatch(launch):
                log_startup(launch, f"state_http_{status}")
        compressed = GZIP_ASSETS.get(body) if isinstance(body, bytes) else None
        use_gzip = compressed is not None and any(
            coding.strip().lower() == "gzip" for coding in self.headers.get("Accept-Encoding", "").split(","))
        if use_gzip:
            body = compressed
        if mime == "application/json":
            body = json.dumps(body,ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime if mime.startswith(("font/", "image/")) else mime+"; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control",cache)
        if compressed is not None:
            self.send_header("Vary","Accept-Encoding")
        if use_gzip:
            self.send_header("Content-Encoding","gzip")
        self.send_header("Referrer-Policy","no-referrer")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/config":
            return self.reply(200, {"demo":DEMO})
        if path == "/weather":
            return self.reply(200, campus_weather.current(), cache="no-store")
        if path not in ASSETS:
            return self.reply(404,{})
        body,mime = ASSETS[path]
        if path == "/":
            launch = secrets.token_hex(6)
            log_startup(launch, "page_requested")
            return self.reply(200, body.replace(b"__LAUNCH_ID__", launch.encode()), mime)
        cache = "public, max-age=31536000, immutable" if path.count(".")==2 else "no-cache"
        self.reply(200,body,mime,cache)

    def do_POST(self):
        try:
            if self.headers.get_content_type() != "application/json":
                raise Problem(415,"Нужен JSON.")
            size = int(self.headers.get("Content-Length","0"))
            limit = 6100000 if self.path == "/api/market" and MARKET_APPROVED and not DEMO else 8192
            if limit > 8192:
                raw = self.headers.get("Authorization","")
                if not raw.startswith("tma ") or not validate_init_data(raw[4:],TOKEN):
                    raise Problem(401,"Открой приложение заново через Telegram.")
            if not 0 < size <= limit:
                raise Problem(400,"Некорректный запрос.")
            data = json.loads(self.rfile.read(size))
            if not isinstance(data,dict):
                raise Problem(400,"Некорректный запрос.")
            if self.path == "/startup-event":
                launch, event = data.get("launch"), data.get("event")
                if not (isinstance(launch, str) and STARTUP_ID.fullmatch(launch)
                        and isinstance(event, str) and event in STARTUP_EVENTS):
                    raise Problem(400, "Некорректное событие.")
                log_startup(launch, event)
                return self.reply(200, {})
            raw = self.headers.get("Authorization","")
            auth = validate_init_data(raw[4:],TOKEN) if raw.startswith("tma ") else None
            if auth and int(auth["auth_date"]) <= time.time()+30 and isinstance(auth.get("user"),dict) and type(auth["user"].get("id")) is int and auth["user"].get("first_name"):
                user = auth["user"]
            else:
                raise Problem(401,"Открой приложение заново через Telegram.")
            if not self.path.startswith("/api/"):
                raise Problem(404,"Страница не найдена.")
            with closing(connect()) as db, db:
                result = api(db,self.path[5:],data,user)
                if "week" in result:
                    result["week"]["now"] = int(time.time()*1000)
                if "me" in result:
                    result["admin"] = user["id"] == ADMIN_TELEGRAM_ID
            if self.path == "/api/state":
                result["demo"] = DEMO
            self.reply(200,result)
        except Problem as e:
            self.reply(e.status,{"error":str(e)})
        except (ValueError,TypeError):
            self.reply(400,{"error":"Некорректный запрос."})
        except sqlite3.Error:
            self.reply(503,{"error":"База временно недоступна. Попробуй ещё раз."})


if __name__ == "__main__":
    if not DEMO and not TOKEN:
        raise SystemExit("Set BOT_TOKEN or use DEMO=1 for local preview")
    if REQUIRE_ROOM_APPROVAL and not ADMIN_TELEGRAM_ID:
        raise SystemExit("Set ADMIN_TELEGRAM_ID for room approval")
    setup()
    ResidentServer(("127.0.0.1" if DEMO else os.getenv("HOST","127.0.0.1"),
                         int(os.getenv("PORT","8787"))), Handler).serve_forever()
