import calendar
import sqlite3
from contextlib import closing
from datetime import datetime
from zoneinfo import ZoneInfo
import server
import json
import os
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

TOKEN = os.environ["BOT_TOKEN"]
URL = os.environ["APP_URL"]


def call(method, **params):
    req = Request(f"https://api.telegram.org/bot{TOKEN}/{method}",
                  data=json.dumps(params).encode(), headers={"Content-Type":"application/json"})
    with urlopen(req, timeout=40) as response:
        return json.load(response)["result"]


# Флудилка is the renamed General topic. Only this verified forum is allowed.
FLOOD_CHAT_ID = int(os.getenv("BIRTHDAY_FLOOD_CHAT_ID") or 0)


def congratulate(db, now):
    if FLOOD_CHAT_ID >= 0:
        return
    today = now.strftime("%d.%m")
    extra = "29.02" if today == "28.02" and not calendar.isleap(now.year) else today
    due = db.execute("""SELECT id,name FROM birthdays JOIN people USING(id)
                        WHERE day_month IN (?,?) AND sent_year IS NOT ? LIMIT 1""",
                     (today,extra,now.year)).fetchone()
    if not due:
        return
    chat_id = FLOOD_CHAT_ID
    chat = call("getChat",chat_id=chat_id)
    if (chat.get("id") != chat_id or chat.get("type") != "supergroup"
            or not chat.get("is_forum")):
        return
    with db:
        claimed = db.execute("""UPDATE birthdays SET sent_year=? WHERE id=? AND sent_year IS NOT ?
                                AND day_month IN (?,?)""",(now.year,due["id"],now.year,today,extra))
        if not claimed.rowcount:
            return
    try:
        # General must be addressed without message_thread_id. Never retry in another topic.
        call("sendMessage",chat_id=chat_id,
             text=f"🎂 {due['name']}, с днём рождения! 🥳\nПусть в Диске всегда будет с кем посмеяться, а за дверью ждут хорошие соседи и классные приключения!",
             link_preview_options={"is_disabled":True})
    except HTTPError:
        with db:
            db.execute("UPDATE birthdays SET sent_year=NULL WHERE id=? AND sent_year=?",(due["id"],now.year))
        raise


def run():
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
            for update in call("getUpdates",offset=offset,timeout=25,allowed_updates=["message"]):
                msg = update.get("message",{})
                command = (msg.get("text","").split() or [""])[0].split("@")[0]
                if msg.get("chat",{}).get("type") == "private" and command in ("/start","/birthday"):
                    try:
                        call("sendMessage",chat_id=msg["chat"]["id"],
                             parse_mode="HTML",
                             text=("Открой «Мой профиль» → «День рождения», чтобы включить поздравления в группе «ЦУ в Диске» или удалить дату."
                                   if command == "/birthday" else "<b>Кто живёт рядом?</b> 👋\n\n"
                                   "Выбери свой блок и комнату, например <b>A · 302a</b>. "
                                   "Увидишь, с кем делишь комнату, кто живёт в твоём блоке "
                                   "и кого можно встретить на этаже."),
                             reply_markup={"inline_keyboard":[[{"text":"Найти соседей","web_app":{"url":URL}}]]})
                    except HTTPError as err:
                        if err.code != 403:
                            raise
                offset = update["update_id"] + 1
            if time.monotonic() >= next_check:
                next_check = time.monotonic()+25
                try:
                    with closing(server.connect()) as db:
                        congratulate(db,datetime.now(ZoneInfo("Europe/Moscow")))
                except sqlite3.Error:
                    print("Birthday database unavailable, will retry",flush=True)
            delay = 1
        except (URLError,TimeoutError,OSError,sqlite3.Error) as err:
            print("Telegram retry",getattr(err,"code",None),flush=True)
            if isinstance(err,HTTPError) and err.code == 429:
                delay = max(delay, json.load(err).get("parameters",{}).get("retry_after",1))
            time.sleep(delay)
            delay = min(delay*2,60)


if __name__ == "__main__":
    run()
