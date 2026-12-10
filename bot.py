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


def run():
    offset = 0
    configured = False
    delay = 1
    while True:
        try:
            if not configured:
                call("setChatMenuButton", menu_button={"type":"web_app","text":"Соседи","web_app":{"url":URL}})
                call("setMyCommands",commands=[{"command":"start","description":"Открыть соседей"}])
                configured = True
            for update in call("getUpdates",offset=offset,timeout=25,allowed_updates=["message"]):
                msg = update.get("message",{})
                if msg.get("chat",{}).get("type") == "private" and msg.get("text","").split("@")[0].split()[:1] == ["/start"]:
                    try:
                        call("sendMessage",chat_id=msg["chat"]["id"],
                             parse_mode="HTML",
                             text=("<b>Кто живёт рядом?</b> 👋\n\n"
                                   "Выбери свой блок и комнату, например <b>A · 302a</b>. "
                                   "Увидишь, с кем делишь комнату, кто живёт в твоём блоке "
                                   "и кого можно встретить на этаже."),
                             reply_markup={"inline_keyboard":[[{"text":"Найти соседей","web_app":{"url":URL}}]]})
                    except HTTPError as err:
                        if err.code != 403:
                            raise
                offset = update["update_id"] + 1
            delay = 1
        except (URLError,TimeoutError,OSError) as err:
            print("Telegram retry",getattr(err,"code",None),flush=True)
            if isinstance(err,HTTPError) and err.code == 429:
                delay = max(delay, json.load(err).get("parameters",{}).get("retry_after",1))
            time.sleep(delay)
            delay = min(delay*2,60)


if __name__ == "__main__":
    run()
