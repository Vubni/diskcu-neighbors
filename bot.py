import argparse
import html
from urllib.parse import parse_qsl, urlencode, urlsplit
import secrets
from pathlib import Path
import calendar
import sqlite3
from contextlib import closing
from datetime import datetime
from zoneinfo import ZoneInfo
import server
import json
import os
import time
from http.client import HTTPException
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

TOKEN = os.environ["BOT_TOKEN"]
URL = os.environ["APP_URL"]


def call(method, *, uploads=None, **params):
    if uploads or method in ("sendPhoto", "editMessageMedia"):
        boundary = secrets.token_hex(16)
        body = bytearray()
        for key, value in params.items():
            if isinstance(value, (dict,list)):
                value = json.dumps(value,ensure_ascii=False)
            body.extend(f'--{boundary}\r\nContent-Disposition: form-data; name="{key}"\r\n\r\n{value}\r\n'.encode())
        if not uploads:
            uploads = {"card": (Path(__file__).parent / "static/birthday.png").read_bytes()}
        for key, image in uploads.items():
            filename, media_type = ("birthday.png","image/png") if key=="card" else (key+".jpg","image/jpeg")
            body.extend(f'--{boundary}\r\nContent-Disposition: form-data; name="{key}"; filename="{filename}"\r\nContent-Type: {media_type}\r\n\r\n'.encode())
            body.extend(image)
            body.extend(b"\r\n")
        body.extend(f"--{boundary}--\r\n".encode())
        mime = "multipart/form-data; boundary=" + boundary
    else:
        body, mime = json.dumps(params).encode(), "application/json"
    req = Request(f"https://api.telegram.org/bot{TOKEN}/{method}",
                  data=bytes(body), headers={"Content-Type":mime})
    with urlopen(req, timeout=40) as response:
        payload = json.load(response)
        expected = {"sendMediaGroup": list, "getUpdates": list, "getChat": dict, "sendMessage": dict, "sendPhoto": dict, "editMessageMedia": dict}.get(method, bool)
        if not isinstance(payload, dict) or not isinstance(payload.get("result"), expected):
            raise ValueError("Unexpected Telegram response")
        return payload["result"]


def send_listing(user, kind, amount, wing, fields, images):
    if not server.MARKET_APPROVED or server.DEMO:
        raise ValueError("Marketplace disabled")
    lines = [f'<b>{html.escape(amount)} · {html.escape(fields["title"])}</b>']
    if fields["description"]:
        lines.extend(["",html.escape(fields["description"])])
    lines.append("")
    place = " · ".join(filter(None, ["Корпус "+wing if wing else "",fields["when"]]))
    if place:
        lines.append(("📍 " if wing else "🕒 ") + html.escape(place))
    username = user.get("username")
    link = "https://t.me/"+username if username else f'tg://user?id={user["id"]}'
    label = "@"+username if username else " ".join(filter(None,[user["first_name"],user.get("last_name")]))[:60]
    lines.extend([f'💬 <a href="{html.escape(link)}">Написать · {html.escape(label)}</a>', "", "#"+kind.lower()])
    caption = "\n".join(lines)
    target = dict(chat_id=-1004313254279, message_thread_id=11146)
    if not images:
        return call("sendMessage",**target,text=caption,parse_mode="HTML",link_preview_options={"is_disabled":True})
    uploads = {f"photo{i}":image for i,image in enumerate(images)}
    if len(images)==1:
        return call("sendPhoto",**target,photo="attach://photo0",uploads=uploads,caption=caption,parse_mode="HTML")
    media = [dict(type="photo",media="attach://"+key) for key in uploads]
    media[0].update(caption=caption,parse_mode="HTML")
    return call("sendMediaGroup",**target,media=media,uploads=uploads)


# Флудилка is the renamed General topic. Only this verified forum is allowed.
FLOOD_CHAT_ID = int(os.getenv("BIRTHDAY_FLOOD_CHAT_ID") or 0)


def birthday_caption(people):
    lines = ["🎂 <b>С днём рождения!</b>", ""]
    for person in people:
        name = " ".join(person["name"].split())[:64] or "Сосед по Диску"
        line = f"<b>{html.escape(name)}</b>"
        if person["username"] and person["tag"] == person["username"]:
            line += " @" + html.escape(person["username"])
        if person["share_room"]:
            side = "" if server.is_single(person["wing"],person["num"]) else person["side"]
            room = f"{person['wing']} · {person['num']}{side or ''}"
            line += "  —  " + html.escape(room)
        lines.append(line)
    lines += ["", "Пусть «зайду на пять минут» почаще заканчивается словами «ничего себе, уже светает». И пусть всегда будет к кому так зайти ❤️", "", "Обнимаем, соседи из Диска"]
    return "\n".join(lines)


def congratulate(db, now):
    if FLOOD_CHAT_ID >= 0:
        return
    today = now.strftime("%d.%m")
    extra = "29.02" if today == "28.02" and not calendar.isleap(now.year) else today
    args = (today,extra,now.year)
    query = """SELECT id,name,username,wing,num,side,share_room AND choice_version IS NOT NULL AS share_room,tag
               FROM birthdays JOIN people USING(id)
               WHERE day_month IN (?,?) AND sent_year IS NOT ? ORDER BY id"""
    if not db.execute(query+" LIMIT 1",args).fetchone():
        return
    chat = call("getChat",chat_id=FLOOD_CHAT_ID)
    if (chat.get("id") != FLOOD_CHAT_ID or chat.get("type") != "supergroup"
            or not chat.get("is_forum")):
        return
    with db:
        db.execute("BEGIN IMMEDIATE")
        batch = []
        for row in db.execute(query,args):
            candidate = birthday_caption(batch+[row])
            if len(candidate.encode("utf-16-le")) > 2048:
                break
            batch.append(row)
        if not batch:
            return
        claims = [(now.year,r["id"]) for r in batch]
        db.executemany("UPDATE birthdays SET sent_year=? WHERE id=?",claims)
    try:
        # General is the renamed Флудилка. No thread ID and no fallback to another chat.
        call("sendPhoto",chat_id=FLOOD_CHAT_ID,photo="attach://card",
             caption=birthday_caption(batch),parse_mode="HTML")
    except HTTPError:
        with db:
            db.executemany("UPDATE birthdays SET sent_year=NULL WHERE sent_year=? AND id=?",claims)
        raise


def launch_agreements(db, *, enqueue=False):
    """Preview or atomically schedule one invitation per eligible resident."""
    if server.DEMO:
        raise ValueError("Launch disabled in demo mode")
    with db:
        db.execute("BEGIN IMMEDIATE")
        if db.execute("SELECT 1 FROM agreement_launch").fetchone():
            return 0
        now = int(time.time())
        count = 0
        for person in db.execute("""SELECT * FROM people p WHERE id>0
                AND NOT EXISTS (SELECT 1 FROM testers WHERE telegram_id=p.id)
                AND NOT EXISTS (SELECT 1 FROM activity WHERE resident=p.id AND
                    ((kind IN ('agreement','telegram') AND enabled=0)
                    OR (kind IN ('agreement','block') AND unread IS NOT NULL)))"""):
            uid, wing, num, side = (person[k] for k in ("id","wing","num","side"))
            single = server.is_single(wing,num)
            for area in (["single"] if single else [side,"block"]):
                total = db.execute("""SELECT count(*) FROM people WHERE wing=? AND num=?
                                      AND (? IN ('block','single') OR side=?)""",
                                   (wing,num,area,side)).fetchone()[0]
                rows = server.agreement_rows(db,wing,num,area,None)
                if total<2 or server.agreement_progress(rows,area,total)==len(server.agreement_topics(area)):
                    continue
                count += 1
                if enqueue:
                    kind = "block" if area=="block" else "agreement"
                    db.execute(f"""INSERT INTO activity(resident,kind,event,unread,created,due)
                                   VALUES (?,?,'launch',hex(randomblob(8)),?,?) {server.QUEUE_EVENT}""",
                               (uid,kind,now,now))
                break
        if enqueue and count:
            db.execute("INSERT INTO agreement_launch VALUES (1)")
        return count


def notice_message(rows):
    parts, buttons = [], []
    for row in rows:
        kind, event = row["kind"], row["event"]
        title, body, label = server.notice_copy(kind,event)
        mark = {"ready":"✅","launch":"🏡","joined":"👋","reset":"🔄","change":"✏️"}.get(event,"💬")
        parts.append(f"{mark} <b>{html.escape(title)}</b>\n\n{html.escape(body)}")
        target = {"agreement":"room","block":"block","neighbor":"neighbors"}[kind]
        url = urlsplit(URL)
        query = urlencode([*parse_qsl(url.query,keep_blank_values=True),("open",target)])
        button = dict(text=label,web_app={"url":url._replace(query=query).geturl()})
        if event=="ready":
            button["style"]="success"
        elif kind!="neighbor":
            button["style"]="primary"
        buttons.append([button])
    # A single membership change can affect both groups. Avoid repeating the same
    # explanation three times, while keeping a shortcut for every affected section.
    if len(parts)>1:
        parts=[part.split("\n",1)[0] for part in parts]
        events={r["event"] for r in rows}
        if "reset" in events:
            parts.append("Предложения сохранились. Подтвердите их заново с нынешними соседями.")
        elif events=={"ready"}:
            parts.append("Все пункты подтверждены. Посмотри, о чём вы договорились.")
        elif events & {"proposal","change"}:
            parts.append("Открой предложения соседей, чтобы ответить или предложить свой вариант.")
    return dict(text="\n\n".join(parts),parse_mode="HTML",reply_markup={"inline_keyboard":buttons})


def deliver_notices(db, limit=8):
    """Claim before network I/O. Only retry known failures, never ambiguous timeouts."""
    if server.DEMO:
        return False
    for _ in range(limit):
        now = int(time.time())
        with db:
            db.execute("BEGIN IMMEDIATE")
            first = db.execute("SELECT resident FROM activity WHERE due<=? ORDER BY due LIMIT 1",(now,)).fetchone()
            if not first:
                return False
            uid = first["resident"]
            rows = db.execute("""SELECT a.* FROM activity a JOIN people p ON p.id=a.resident
                WHERE a.resident=? AND a.due<=? AND a.enabled AND a.unread IS NOT NULL
                  AND a.created>? AND p.id>0
                  AND NOT EXISTS (SELECT 1 FROM testers WHERE telegram_id=p.id)
                  AND NOT EXISTS (SELECT 1 FROM activity WHERE resident=p.id AND kind='telegram' AND enabled=0)
                ORDER BY a.kind""",(uid,now,now-86400)).fetchall()
            db.execute("UPDATE activity SET due=NULL WHERE resident=? AND due<=?",(uid,now))
            if not rows:
                continue
            db.executemany("UPDATE activity SET sent=? WHERE resident=? AND kind=?",
                           [(now,uid,r["kind"]) for r in rows])
        try:
            hour = datetime.now(ZoneInfo("Europe/Moscow")).hour
            call("sendMessage",chat_id=uid,disable_notification=hour<9 or hour>=22,**notice_message(rows))
        except HTTPError as err:
            if err.code in (400,403):
                continue
            with db:
                for r in rows:
                    if r["attempts"]<5:
                        delay = 30 * 2**r["attempts"] + secrets.randbelow(10)
                        db.execute("""UPDATE activity SET due=?,attempts=attempts+1,sent=?
                                      WHERE resident=? AND kind=? AND unread=? AND enabled=1""",
                                   (now+delay,r["sent"],uid,r["kind"],r["unread"]))
            # The polling loop honors Telegram's retry_after for all requests.
            raise
        except (URLError, OSError, HTTPException, ValueError):
            print("Telegram notice delivery unconfirmed",flush=True)
    return True


def run():
    backlog = False
    next_check = 0
    offset = 0
    configured = False
    delay = 1
    while True:
        try:
            if not configured:
                call("setChatMenuButton", menu_button={"type":"web_app","text":"Соседи","web_app":{"url":URL}})
                call("setMyCommands",commands=[{"command":"start","description":"Открыть соседей"},
                                               {"command":"birthday","description":"Указать день рождения"}])
                configured = True
            for update in call("getUpdates",offset=offset,timeout=1 if backlog else 25,allowed_updates=["message"]):
                msg = update.get("message",{})
                command = (msg.get("text","").split() or [""])[0].split("@")[0]
                if msg.get("chat",{}).get("type") == "private" and command in ("/start","/birthday"):
                    try:
                        call("sendMessage",chat_id=msg["chat"]["id"],
                             parse_mode="HTML",
                             text=("Открой «Мой профиль» → «День рождения», чтобы включить поздравления в группе «ЦУ в Диске» или удалить дату."
                                   if command == "/birthday" else "<b>Кто живёт рядом?</b> 👋\n\n"
                                   "Укажи свою комнату, чтобы найти соседей и договориться о быте.\n\n"
                                   "Для <b>A · 302а</b> выбери A, введи 302 и отметь a.\n\n"
                                   f'<a href="{html.escape(URL.rstrip("/") + "/rules")}">Правила и помощь</a> · '
                                   f'<a href="{html.escape(URL.rstrip("/") + "/privacy")}">О данных</a>'),
                             reply_markup={"inline_keyboard":[[{"text":"Найти соседей","web_app":{"url":URL}}]]})
                    except HTTPError as err:
                        if err.code not in (400, 403):
                            raise
                        print("Telegram rejected reply", err.code, flush=True)
                offset = update["update_id"] + 1
            try:
                with closing(server.connect()) as db:
                    backlog = deliver_notices(db)
            except sqlite3.Error:
                print("Notification database unavailable, will retry",flush=True)
            if time.monotonic() >= next_check:
                next_check = time.monotonic()+25
                try:
                    with closing(server.connect()) as db:
                        congratulate(db,datetime.now(ZoneInfo("Europe/Moscow")))
                except sqlite3.Error:
                    print("Birthday database unavailable, will retry",flush=True)
            delay = 1
        except (URLError, OSError, HTTPException, ValueError, sqlite3.Error) as err:
            print("Telegram retry",getattr(err,"code",None),flush=True)
            if isinstance(err,HTTPError) and err.code == 429:
                try:
                    delay = max(delay, int(json.load(err)["parameters"]["retry_after"]))
                except (KeyError, TypeError, ValueError, OverflowError, OSError, HTTPException):
                    pass  # Keep the exponential backoff if the response was truncated.
            time.sleep(delay)
            delay = min(delay*2,60)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--agreements-launch",choices=("preview","enqueue"))
    args = parser.parse_args()
    if args.agreements_launch:
        with closing(server.connect()) as db:
            print("Получателей:",launch_agreements(db,enqueue=args.agreements_launch=="enqueue"))
    else:
        run()
