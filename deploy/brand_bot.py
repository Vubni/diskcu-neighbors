"""Apply the Telegram profile once, using BOT_TOKEN from the environment."""
import json
import os
from pathlib import Path
from urllib.request import Request, urlopen
from uuid import uuid4

base = "https://api.telegram.org/bot" + os.environ["BOT_TOKEN"] + "/"
name = "Соседи · Диск"
bio = "Кто живёт рядом в «Диске»? Найди соседей по комнате, блоку и этажу."
description = ("Живёшь в «Диске»? Здесь можно познакомиться с соседями.\n\n"
               "Укажи свою комнату и посмотри, кто уже заселился рядом. "
               "Нажми на имя соседа, чтобы открыть его профиль в Telegram.")


def request(method, body, content_type):
    req = Request(base + method, data=body, headers={"Content-Type": content_type})
    with urlopen(req, timeout=40) as response:
        return json.load(response)["result"]


def call(method, **params):
    return request(method, json.dumps(params).encode(), "application/json")


def apply():
    me = call("getMe")
    if me["username"] != "disk_new_bot":
        raise RuntimeError("Unexpected bot account")
    boundary = uuid4().hex
    photo = Path(__file__).resolve().parents[1] / "brand/avatar.jpg"
    part = json.dumps({"type":"static","photo":"attach://avatar"})
    body = (f'--{boundary}\r\nContent-Disposition: form-data; name="photo"\r\n\r\n{part}\r\n'
            f'--{boundary}\r\nContent-Disposition: form-data; name="avatar"; filename="avatar.jpg"\r\n'
            'Content-Type: image/jpeg\r\n\r\n').encode() + photo.read_bytes() + f'\r\n--{boundary}--\r\n'.encode()
    request("setMyProfilePhoto", body, "multipart/form-data; boundary=" + boundary)
    for setter, getter, key, value in [
        ("setMyName","getMyName","name",name),
        ("setMyShortDescription","getMyShortDescription","short_description",bio),
        ("setMyDescription","getMyDescription","description",description)
    ]:
        call(setter, **{key:value})
        assert call(getter)[key] == value
        # An existing Russian override takes precedence over the default text.
        if call(getter,language_code="ru")[key] != value:
            call(setter,language_code="ru",**{key:value})
        assert call(getter,language_code="ru")[key] == value
    assert call("getUserProfilePhotos", user_id=me["id"], limit=1)["photos"]
    print("Verified profile photo, name, short and full descriptions for @" + me["username"])


if __name__ == "__main__":
    apply()
