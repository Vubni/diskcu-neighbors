import json
import os
import re
import sqlite3
import time
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from auth import validate_init_data

ROOT = Path(__file__).parent
DEMO = os.getenv("DEMO") == "1"
TOKEN = os.getenv("BOT_TOKEN", "")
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


def setup():
    with closing(connect()) as db, db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS rooms (
          wing TEXT, num INTEGER, side TEXT, capacity INTEGER NOT NULL,
          PRIMARY KEY (wing,num,side));
        CREATE TABLE IF NOT EXISTS people (
          id INTEGER PRIMARY KEY, name TEXT, username TEXT, photo TEXT,
          wing TEXT, num INTEGER, side TEXT,
          FOREIGN KEY (wing,num,side) REFERENCES rooms);
        """)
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
        raise Problem(400, "Проверь блок, номер и букву комнаты.")
    return wing, int(num), side


def api(db, route, data, user):
    uid = user["id"]
    name = " ".join(filter(None, [user["first_name"], user.get("last_name")]))
    profile = (name, user.get("username"), user.get("photo_url"))
    db.execute("BEGIN IMMEDIATE")
    if route in ("lookup","join"):
        key = address(data)
        room = db.execute("SELECT capacity FROM rooms WHERE (wing,num,side)=(?,?,?)", key).fetchone()
        if route == "lookup":
            return {"capacity":room[0] if room else None}
        if not room:
            capacity = data.get("capacity")
            if type(capacity) != int or not 1 <= capacity <= 99:
                raise Problem(400,"Укажи вместимость комнаты от 1 до 99.")
            db.execute("INSERT INTO rooms VALUES (?,?,?,?)", (*key,capacity))
        else:
            occupied = db.execute("SELECT count(*) FROM people WHERE (wing,num,side)=(?,?,?) AND id!=?", (*key,uid)).fetchone()[0]
            if occupied >= room[0]:
                raise Problem(409,"Все места уже заняты. Проверь номер комнаты.")
        db.execute("""INSERT INTO people VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
                    wing=excluded.wing,num=excluded.num,side=excluded.side""", (uid,*profile,*key))
    elif route != "state":
        raise Problem(404,"Страница не найдена.")
    db.execute("UPDATE people SET name=?,username=?,photo=? WHERE id=?", (*profile,uid))
    me = db.execute("SELECT * FROM people JOIN rooms USING (wing,num,side) WHERE id=?", (uid,)).fetchone()
    if not me:
        return {"me":None,"neighbors":[]}
    rows = db.execute("SELECT * FROM people WHERE id!=? AND (wing=? OR num/100=?) ORDER BY name,id",
                      (uid, me["wing"], me["num"]//100))
    return {"me":dict(me), "neighbors":[dict(r) for r in rows]}


class Handler(BaseHTTPRequestHandler):
    def reply(self, status, body, mime="application/json"):
        if mime == "application/json":
            body = json.dumps(body,ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime+"; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control","no-store")
        self.send_header("Referrer-Policy","no-referrer")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/config":
            return self.reply(200, {"demo":DEMO})
        files = {"/":("index.html","text/html"),"/app.js":("app.js","text/javascript"),"/style.css":("style.css","text/css")}
        if path not in files:
            return self.reply(404,{})
        file,mime = files[path]
        self.reply(200,(ROOT/"static"/file).read_bytes(),mime)

    def do_POST(self):
        try:
            if self.headers.get_content_type() != "application/json":
                raise Problem(415,"Нужен JSON.")
            size = int(self.headers.get("Content-Length","0"))
            if not 0 < size <= 8192:
                raise Problem(400,"Некорректный запрос.")
            data = json.loads(self.rfile.read(size))
            if not isinstance(data,dict):
                raise Problem(400,"Некорректный запрос.")
            raw = self.headers.get("Authorization","")
            auth = validate_init_data(raw[4:],TOKEN) if raw.startswith("tma ") else None
            if DEMO:
                user = {"id":1,"first_name":"Гость"}
            elif auth and int(auth["auth_date"]) <= time.time()+30 and isinstance(auth.get("user"),dict) and type(auth["user"].get("id")) is int and auth["user"].get("first_name"):
                user = auth["user"]
            else:
                raise Problem(401,"Открой приложение заново через Telegram.")
            if not self.path.startswith("/api/"):
                raise Problem(404,"Страница не найдена.")
            with closing(connect()) as db, db:
                result = api(db,self.path[5:],data,user)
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
    setup()
    ThreadingHTTPServer(("127.0.0.1" if DEMO else os.getenv("HOST","127.0.0.1"),
                         int(os.getenv("PORT","8787"))), Handler).serve_forever()
