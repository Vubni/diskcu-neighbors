import argparse
import csv
import html
import io
import re
import unicodedata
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
import zipfile
from xml.etree import ElementTree as ET
from http.client import HTTPException
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

TOKEN = os.getenv("BOT_TOKEN","")
URL = os.getenv("APP_URL","")


def call(method, *, uploads=None, request_timeout=40, **params):
    if uploads or method=="editMessageMedia" or (method=="sendPhoto" and params.get("photo","").startswith("attach://")):
        boundary = secrets.token_hex(16)
        body = bytearray()
        for key, value in params.items():
            if isinstance(value, (dict,list,bool)):
                value = json.dumps(value,ensure_ascii=False)
            body.extend(f'--{boundary}\r\nContent-Disposition: form-data; name="{key}"\r\n\r\n{value}\r\n'.encode())
        if not uploads:
            uploads = {"card": CARD_PATH.read_bytes()}
        for key, image in uploads.items():
            if key=="document":
                filename, media_type, image = image
            else:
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
    with urlopen(req, timeout=request_timeout) as response:
        payload = json.load(response)
        expected = {"sendMediaGroup": list, "getUpdates": list, "getChat": dict, "getMe": dict, "sendMessage": dict, "sendDocument": dict,
                    "getUserProfilePhotos": dict, "getFile": dict, "sendPhoto": dict, "editMessageMedia": dict}.get(method, bool)
        if not isinstance(payload, dict) or payload.get("ok") is False or not isinstance(payload.get("result"), expected):
            raise ValueError("Unexpected Telegram response")
        return payload["result"]


REPORT_HEADERS = {
    "summary": ("Показатель", "Значение"),
    "people": ("Имя", "Имя пользователя", "Telegram ID", "Корпус", "Комната", "Участие",
               "Подтверждено лично", "Доступно тем", "Согласовано всеми", "Ждём ответа", *server.TOPIC_NAMES),
    "groups": ("Корпус", "Тип", "Номер", "Жильцов", "Всего тем", "Предложено", "Согласовано", *server.TOPIC_NAMES),
    "topics": ("Тема", "Доступно жильцам", "Подтвердили", "Ждём ответа", "Без предложения",
               "Групп с соседями", "С предложением", "Согласовали все"),
    "wings": ("Корпус", "Жильцов", "Участвуют", "Все 7 лично", "Часть тем", "Без подтверждений",
              "Нет соседей", "Ждём ответа", "Все доступные", "Все 7 согласованы"),
    "days": ("Дата, МСК", "Новые профили", "Запускали бота", "Открывали приложение", "Подтверждали пункты"),
}


def report_rows(stats, section):
    s, f = stats["summary"], stats["filters"]
    if section=="summary":
        yield "Срез на", datetime.fromtimestamp(stats["at"],server.MOSCOW).strftime("%d.%m.%Y %H:%M МСК")
        yield "Корпус", f["wing"] or "Все"
        yield "Этаж", f["floor"] or "Все"
        yield "Зарегистрировано жильцов", s["total"]
        yield "Действующие профили за последние 30 дней", sum(d["registrations"] for d in stats["days"])
        yield "Дата регистрации неизвестна", s["unknown"]
        if stats["reach"]:
            reach = stats["reach"]
            yield "Начало периода учёта запусков", reach["since"]
            yield "Уникальных пользователей бота и приложения", reach["unique"]
            yield "Запустили бота командой /start", reach["start"]
            yield "Открыли приложение", reach["app"]
            yield "Предложили или подтвердили пункт", reach["vote"]
        yield "Подтвердили хотя бы одну тему", s["active"]
        yield "Лично подтвердили все 7 тем", s["full"]
        yield "Лично подтвердили часть тем", s["partial"]
        yield "Лично подтвердили все доступные темы", s["available"]
        yield "Без подтверждений при наличии соседей", s["none"]
        yield "Нет зарегистрированных соседей", s["alone"]
        yield "Ждём ответа хотя бы по одной теме", s["waiting"]
        yield "Все 7 тем согласованы с соседями", s["agreed"]
        yield "Комнаты с жильцами", s["rooms"]
        yield "Комнаты с согласованными условиями по всем темам", s["readyRooms"]
        yield "Блоки с жильцами", s["blocks"]
        yield "Блоки с согласованными условиями по всем темам", s["readyBlocks"]
        yield "Строк на листе «Жильцы» с учётом фильтров", len(stats["people"])
        if f["status"]:
            yield "Фильтр участия", {**server.PROGRESS_LABELS, "waiting":"Ждём ответа",
                "agreed":"Согласованы все 7","available":"Все доступные"}[f["status"]]
        if f["topic"]>=0:
            yield "Выбранная тема", server.TOPIC_NAMES[f["topic"]]
            yield "Статус по теме", {**server.ANSWER_LABELS,"confirmed":"Есть подтверждение",
                                     "":"Все"}[f["answer"]]
        if f["query"]:
            yield "Поиск по жильцам", "Применён"
    elif section=="people":
        for p in stats["people"]:
            yield (p["name"], p["username"] or "", str(p["id"]), p["wing"], p["room"],
                   server.PROGRESS_LABELS[p["status"]], p["votes"], p["eligible"], p["agreed"],
                   p["answers"].count("pending"), *(server.ANSWER_LABELS[v] for v in p["answers"]))
    elif section=="groups":
        for g in stats["groups"]:
            yield (g["wing"],g["kind"],g["room"],g["size"],g["total"],g["started"],g["agreed"],*g["counts"])
    elif section=="topics":
        for t in stats["topics"]:
            yield (t["title"],t["eligible"],t["votes"],t["pending"],t["eligible"]-t["votes"]-t["pending"],
                   t["groups"],t["started"],t["agreed"])
    elif section=="wings":
        for w in stats["wings"]:
            yield tuple(w[k] for k in ("wing","total","active","full","partial","none","alone",
                                       "waiting","available","agreed"))
    elif section=="days":
        for d in stats["days"]:
            yield d["day"],d["registrations"],d["start"],d["app"],d["vote"]


def report_value(value):
    if not isinstance(value,str):
        return value
    return re.sub(r"[\x00-\x1f\ud800-\udfff\ufffe\uffff]", " ", value)[:32767]


def csv_value(value):
    value = report_value(value)
    if isinstance(value,str) and value.lstrip(" \ufeff\u200b").startswith(("=","+","-","@","＝","＋","－","＠")):
        return "'"+value
    return value


def fill_report_sheet(content, stats, section):
    # The empty workbook supplies fonts, widths, headings and print settings.
    ns = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    root = ET.fromstring(content)
    rows = root.find(ns+"sheetData")
    template = rows.find(ns+"row[@r='6']")
    styles = {cell.get("r")[:-1]:cell.get("s","0") for cell in template}
    rows.remove(template)
    last = 5
    for last,values in enumerate(report_rows(stats,section),6):
        attrs = dict(r=str(last),ht="14",customHeight="1")
        if section=="people" and len(values[0])>30:
            attrs["ht"] = str(14*min(28,1+len(values[0])//28))
        row = ET.SubElement(rows,ns+"row",attrs)
        for i,value in enumerate(values):
            if value is None:
                continue
            col = chr(66+i)
            cell = ET.SubElement(row,ns+"c",r=col+str(last),s=styles[col])
            if section=="days" and i==0:
                value = (datetime.fromisoformat(value)-datetime(1899,12,30)).days
            if type(value) is int:
                ET.SubElement(cell,ns+"v").text = str(value)
            else:
                cell.set("t","inlineStr")
                part = ET.SubElement(cell,ns+"is")
                ET.SubElement(part,ns+"t").text = report_value(value)
    tail = chr(65+len(REPORT_HEADERS[section]))+str(last)
    dimension = root.find(ns+"dimension")
    if dimension is not None:
        dimension.set("ref","A1:"+tail)
    if last>5 and section!="summary":
        root.insert(list(root).index(rows)+1, ET.Element(ns+"autoFilter",ref="B5:"+tail))
    return ET.tostring(root, encoding="utf-8", xml_declaration=True)


def report_file(stats, fmt, section):
    if fmt=="csv":
        output = io.StringIO(newline="")
        writer = csv.writer(output,delimiter=";",quoting=csv.QUOTE_ALL)
        writer.writerow(REPORT_HEADERS[section])
        writer.writerows(map(csv_value,row) for row in report_rows(stats,section))
        return output.getvalue().encode("utf-8-sig")
    output = io.BytesIO()
    sheets = {f"xl/worksheets/sheet{i}.xml":key for i,key in enumerate(REPORT_HEADERS,1)}
    with zipfile.ZipFile(server.ROOT/"static"/"report-template.xlsx") as template, \
            zipfile.ZipFile(output,"w",compression=zipfile.ZIP_DEFLATED) as book:
        for path in template.namelist():
            content = template.read(path)
            if path in sheets:
                content = fill_report_sheet(content,stats,sheets[path])
            book.writestr(path,content)
    return output.getvalue()


def send_report(uid, stats, fmt, section):
    if uid!=server.ADMIN_TELEGRAM_ID or uid<=0 or server.DEMO:
        raise ValueError("Administrator required")
    timestamp = datetime.fromtimestamp(stats["at"],server.MOSCOW)
    filename = f"disk-{section}-{timestamp:%Y%m%d-%H%M}.{fmt}"
    mime = ("text/csv" if fmt=="csv" else "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    filters = stats["filters"]
    scope = ("Корпус "+filters["wing"] if filters["wing"] else "Все корпуса")
    if filters["floor"]:
        scope += f', {filters["floor"]} этаж'
    caption = f'{server.REPORTS[section]} · {timestamp:%d.%m.%Y %H:%M} МСК\n{scope}'
    if section in ("people","all"):
        caption += f'\nЖильцов в выборке — {len(stats["people"])}. Файл содержит персональные данные.'
    document = report_file(stats,fmt,section)
    sent = call("sendDocument",chat_id=uid,caption=caption,request_timeout=25,
                uploads={"document":(filename,mime,document)})
    if (not isinstance(sent,dict) or not sent.get("message_id") or not isinstance(sent.get("chat"),dict)
            or sent["chat"].get("id")!=uid or sent["chat"].get("type")!="private"):
        raise ValueError("No matching delivery receipt")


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
CARD_PATH = Path(__file__).parent / "static/birthday.png"
SKY_PATH = CARD_PATH.with_name("birthday-sky.png")
# Radius and balloon centers on the 1536 x 1024 skyline, in caption order.
BALLOONS = {
    1: (245, [(779,299)]),
    2: (220, [(510,337),(1001,275)]),
    3: (182, [(373,357),(768,239),(1163,357)]),
    4: (151, [(293,389),(594,219),(937,219),(1238,389)]),
    5: (133, [(278,409),(507,201),(768,342),(1029,201),(1258,409)]),
    6: (126, [(265,429),(397,177),(629,335),(907,335),(1139,177),(1271,429)]),
}
TRANSLIT = str.maketrans(dict(zip(
    "абвгдеёжзийклмнопрстуфхцчшщъыьэюя",
    ("a","b","v","g","d","e","yo","zh","z","i","y","k","l","m","n","o","p","r","s","t","u",
     "f","kh","ts","ch","sh","shch","","y","","e","yu","ya"),strict=True)))


def birthday_command(name, used):
    letters = unicodedata.normalize("NFKC",name).lower().translate(TRANSLIT)
    word = re.search("[a-z]+",letters)
    stem = word.group() if word else "sosed"
    for number in range(1,len(used)+2):
        suffix = "" if number==1 else f"_{number}"
        command = "/" + stem[:27-len(suffix)] + suffix + "_s_dr"
        if command not in used:
            return command


def birthday_caption(people):
    lines = ["🎂 <b>С днём рождения!</b>", ""]
    commands = []
    for person in people:
        name = " ".join(person["name"].split())[:64]
        commands.append(birthday_command(name,commands))
        line = f'<a href="tg://user?id={person["id"]}"><b>{html.escape(name)}</b></a>'
        if person["username"] and person["tag"] == person["username"]:
            line += " @" + html.escape(person["username"])
        if person["share_room"]:
            side = "" if server.is_single(person["wing"],person["num"]) else person["side"]
            room = f"{person['wing']} · {person['num']}{side or ''}"
            line += "  —  " + html.escape(room)
        lines.append(line)
    lines += ["", "Пусть «зайду на пять минут» почаще заканчивается словами «ничего себе, уже светает». И пусть всегда будет к кому так зайти ❤️", "", "Обнимаем, соседи из Диска"]
    return "\n".join(lines + ["", *commands])


def birthday_avatar(uid):
    photos = call("getUserProfilePhotos",user_id=uid,limit=1,request_timeout=3)["photos"]
    if photos and photos[0]:
        file_id = max(photos[0],key=lambda item:item["width"])["file_id"]
    else:
        chat = call("getChat",chat_id=uid,request_timeout=3)
        if chat.get("type")!="private" or chat.get("id")!=uid or not chat.get("photo"):
            return None
        file_id = chat["photo"]["big_file_id"]
    path = call("getFile",file_id=file_id,request_timeout=3)["file_path"]
    if not re.fullmatch(r"(?:profile_)?photos/[a-zA-Z0-9_-]+\.jpe?g",path):
        return None
    with urlopen(f"https://api.telegram.org/file/bot{TOKEN}/{path}",timeout=3) as response:
        data = response.read(2_000_001)
    if len(data)<=2_000_000:
        return data


def birthday_card(people):
    try:
        from PIL import Image, ImageOps
    except ImportError:
        print("Birthday avatars unavailable: install Pillow",flush=True)
        return None
    portraits = []
    deadline = time.monotonic()+10
    for person in people:
        portraits.append(person["name"])
        if not person["share_photo"] or time.monotonic()>=deadline:
            continue
        try:
            data = birthday_avatar(person["id"])
            if data:
                with Image.open(io.BytesIO(data),formats=["JPEG"]) as photo:
                    if max(photo.size)<=2048:
                        portraits[-1] = ImageOps.exif_transpose(photo).convert("RGB")
        except (OSError,HTTPException,ValueError,TypeError,KeyError,IndexError,Image.DecompressionBombError):
            continue
    return render_balloons(portraits)


def initial_balloon(name,size,color):
    from PIL import Image, ImageDraw, ImageFont

    face = Image.new("RGB",(size,size),color)
    draw = ImageDraw.Draw(face)
    letter = re.search("[А-ЯЁA-Z]",name.upper())
    if letter:
        char = letter.group()
        subset = "latin" if char.isascii() else "cyrillic"
        path = CARD_PATH.parent / "fonts" / f"onest-{subset}.5-3-2.woff2"
        try:
            font = ImageFont.truetype(str(path),round(size*0.68))
            left,top,right,bottom = draw.textbbox((0,0),char,font=font)
            draw.text(((size-left-right)/2,(size-top-bottom)/2),char,font=font,
                      fill="#ffeed6",stroke_width=max(1,size//60))
            return face
        except OSError:
            pass
    draw.polygon([(size*x/10,size*y/10) for x,y in
                  [(5,2),(5.8,4.2),(8,5),(5.8,5.8),(5,8),(4.2,5.8),(2,5),(4.2,4.2)]],fill="#ffeed6")
    return face


def render_balloons(portraits):
    from PIL import Image, ImageDraw, ImageOps

    with Image.open(SKY_PATH) as background:
        card = background.convert("RGB")
    radius,centers = BALLOONS[len(portraits)]
    ink,red,paper = "#231e19","#ef3510","#ffeed6"
    # Each string curves back to the raised hand on the middle roof.
    strings = Image.new("RGBA",(card.width*2,card.height*2))
    draw = ImageDraw.Draw(strings)
    hand_x,hand_y = 723,662
    for x,y in centers:
        tilt = (hand_x-x)/1400
        knot_x = x+radius*tilt
        knot_y = y+radius*(1-tilt**2)**0.5
        start = knot_y+13
        bend = 30 if abs(x-hand_x)<90 else (x-hand_x)*0.06
        points = []
        for i in range(41):
            t = i/40
            px = knot_x+(hand_x-knot_x)*t+4*t*(1-t)*bend
            py = start+(hand_y-start)*t
            points.append((round(2*px),round(2*py)))
        draw.line(points,fill=ink,width=8)
        draw.polygon([(2*knot_x,2*knot_y-16),
                      (2*knot_x-28,2*knot_y+39+28*tilt),
                      (2*knot_x+28,2*knot_y+39-28*tilt)],fill=red)
    strings = strings.resize(card.size,Image.Resampling.LANCZOS)
    card.paste(strings,mask=strings)
    rim = min(9,round(radius/21))
    for width,color in ((0,ink),(5,red),(5+rim,paper),(5+2*rim,None)):
        size = 2*(radius-width)
        mask = Image.new("L",(size*3,size*3))
        ImageDraw.Draw(mask).ellipse((0,0,size*3-1,size*3-1),fill=255)
        mask = mask.resize((size,size),Image.Resampling.LANCZOS)
        for i,(photo,(x,y)) in enumerate(zip(portraits,centers,strict=True)):
            fill = color
            if fill is None:
                fill = (initial_balloon(photo,size,red if i%2==0 else ink) if isinstance(photo,str)
                        else ImageOps.fit(photo,(size,size),Image.Resampling.LANCZOS))
            left,top = x-size//2,y-size//2
            card.paste(fill,(left,top,left+size,top+size),mask)
    output = io.BytesIO()
    card.save(output,format="PNG",compress_level=2)
    return output.getvalue()


def congratulate(db, now):
    if FLOOD_CHAT_ID >= 0:
        return
    today = now.strftime("%d.%m")
    extra = "29.02" if today == "28.02" and not calendar.isleap(now.year) else today
    args = (today,extra,now.year,len(BALLOONS))
    query = f"""SELECT id,name,username,wing,num,side,share_room AND source='profile' AS share_room,
                      CASE WHEN source='profile' THEN tag END AS tag,{server.BIRTHDAY_PHOTO_SQL} AS share_photo
               FROM birthday_profiles JOIN people USING(id)
               WHERE day_month IN (?,?) AND sent_year IS NOT ? AND source IS NOT NULL
                 AND id>0 AND trim(name)<>'' AND NOT EXISTS (SELECT 1 FROM testers WHERE telegram_id=people.id)
                 AND NOT EXISTS (SELECT 1 FROM block_only_profiles WHERE id=people.id)
               ORDER BY id LIMIT ?"""
    batch = []
    for row in db.execute(query,args):
        if len(birthday_caption(batch+[row]).encode("utf-16-le")) > 2048:
            break
        batch.append(row)
    if not batch:
        return
    chat = call("getChat",chat_id=FLOOD_CHAT_ID)
    if (chat.get("id") != FLOOD_CHAT_ID or chat.get("type") != "supergroup"
            or not chat.get("is_forum")):
        return
    try:
        card = birthday_card(batch)
    except (OSError,ValueError,AttributeError):
        print("Birthday avatar rendering failed, using original card",flush=True)
        card = None
    with db:
        db.execute("BEGIN IMMEDIATE")
        if db.execute(query,args).fetchmany(len(batch)) != batch:
            return
        claims = [(now.year,r["id"]) for r in batch]
        db.executemany("UPDATE birthdays SET sent_year=? WHERE id=?",claims)
    try:
        # General is the renamed Флудилка. No thread ID and no fallback to another chat.
        call("sendPhoto",chat_id=FLOOD_CHAT_ID,photo="attach://card",
             uploads={"card":card} if card else None,caption=birthday_caption(batch),parse_mode="HTML")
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
        if server.agreement_week(db)["closed"] or db.execute("SELECT 1 FROM agreement_launch").fetchone():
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


def app_target(target):
    url = urlsplit(URL)
    query = [(key,value) for key,value in parse_qsl(url.query,keep_blank_values=True) if key!="open"]
    return url._replace(query=urlencode([*query,("open",target)])).geturl()


def notice_message(rows, week=None):
    parts, buttons = [], []
    for row in rows:
        kind, event = row["kind"], row["event"]
        title, body, label = server.notice_copy(kind,event)
        mark = {"ready":"✅","launch":"🏡","joined":"👋","reset":"🔄","change":"✏️"}.get(event,"💬")
        parts.append(f"{mark} <b>{html.escape(title)}</b>\n\n{html.escape(body)}")
        target = {"agreement":"room","block":"block","neighbor":"neighbors"}[kind]
        button = dict(text=label,web_app={"url":app_target(target)})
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
    if week and any(r["kind"]!="neighbor" and r["event"]!="ready" for r in rows):
        parts.append(f'Заполнить соглашение можно до <b>{week["label"]}</b>.')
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
            week = server.agreement_week(db)
            if week["closed"]:
                rows = [r for r in rows if r["kind"]=="neighbor" or r["event"]=="ready"]
            if not rows:
                continue
            db.executemany("UPDATE activity SET sent=? WHERE resident=? AND kind=?",
                           [(now,uid,r["kind"]) for r in rows])
        try:
            hour = datetime.now(ZoneInfo("Europe/Moscow")).hour
            call("sendMessage",chat_id=uid,disable_notification=hour<9 or hour>=22,**notice_message(rows,week))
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


def week_caption(week):
    p = server.week_post(week)
    parts = ["<b>"+html.escape(p["title"])+"</b>", *map(html.escape,p["body"]),
             "<b>"+html.escape(p["deadline"])+"</b> "+html.escape(p["after"]),
             html.escape(p["help"])+f'<a href="{html.escape(p["handbook"])}">Хендбуке</a>.']
    caption = "\n\n".join(parts)
    if len(html.unescape(re.sub("<[^>]+>","",caption)).encode("utf-16-le"))>2048:
        raise ValueError("Photo caption is too long")
    return caption


WEEK_AUDIENCE = """SELECT p.id FROM people p WHERE p.id>0
    AND NOT EXISTS (SELECT 1 FROM testers WHERE telegram_id=p.id)
    AND NOT EXISTS (SELECT 1 FROM activity WHERE resident=p.id AND enabled=0
                    AND kind IN ('telegram','agreement','block'))"""


def send_week_photo(target, caption, photo, *, public=False):
    button = {"text":"Открыть договорённости"}
    if public:
        button["url"]="https://t.me/disk_new_bot?start=agreements"
    else:
        button["web_app"]={"url":app_target("agreements")}
    return send_postcard(target,caption,photo,[[button]])


def send_postcard(target, caption, photo, keyboard, *, silent=False, send_allowed=None, entities=None):
    params = dict(chat_id=target,caption=caption,
                  reply_markup={"inline_keyboard":keyboard},request_timeout=15)
    if entities is None:
        params["parse_mode"] = "HTML"
    else:
        params["caption_entities"] = entities
    if silent:
        params["disable_notification"] = True
    if isinstance(photo,bytes):
        key = "photo" if photo.startswith(b"\xff\xd8") else "card"
        params.update(photo="attach://"+key,uploads={key:photo})
    else:
        params["photo"]=photo
    for attempt in range(3):
        if send_allowed and not send_allowed():
            return None
        try:
            result = call("sendPhoto",**params)
            if (not isinstance(result.get("chat"),dict) or result["chat"].get("id")!=target
                    or type(result.get("message_id")) is not int
                    or result["message_id"]<=0):
                raise ValueError("Unexpected destination or missing receipt")
            return result
        except HTTPError as exc:
            if exc.code!=429 or attempt==2:
                raise
            delay = int(json.load(exc)["parameters"]["retry_after"])
            time.sleep(max(1,delay)+1)


def verify_forum():
    if FLOOD_CHAT_ID!=-1004313254279 or urlsplit(URL).hostname!="diskcu.vubni.ru":
        raise ValueError("Unexpected chat or app")
    chat = call("getChat",chat_id=FLOOD_CHAT_ID,request_timeout=7)
    if (chat.get("id")!=FLOOD_CHAT_ID or chat.get("type")!="supergroup" or not chat.get("is_forum")
            or call("getMe",request_timeout=7).get("username")!="disk_new_bot"):
        raise ValueError("Unexpected forum or bot")


def broadcast_week(db, *, send=False):
    """One explicit, scheduled launch. Never replay a send with an unknown outcome."""
    week = server.agreement_week(db)
    if server.DEMO or not week["news"] or week["start"]!=server.week_start():
        raise ValueError("Check production week configuration")
    caption = week_caption(week)
    cover = server.week_cover()
    if not send:
        print(caption)
        print("Eligible",db.execute("SELECT count(*) FROM ("+WEEK_AUDIENCE+")").fetchone()[0],
              "start",week["start"],"end",week["label"],"cover",len(cover),flush=True)
        return
    if not -90 <= time.time()-week["start"] < 900:
        raise ValueError("Outside broadcast window")
    verify_forum()
    while time.time()<week["start"]:
        time.sleep(max(0,week["start"]-time.time()))
    with db:
        db.execute("BEGIN IMMEDIATE")
        previous = db.execute("SELECT claimed,file_id FROM agreement_week WHERE id=1").fetchone()
        if previous["claimed"] is None:
            if not 0<=time.time()-week["start"]<60:
                raise ValueError("Missed launch")
            db.execute("UPDATE agreement_week SET claimed=? WHERE id=1",(int(time.time()),))
            db.execute("INSERT INTO agreement_delivery(resident) "+WEEK_AUDIENCE)
    file_id = previous["file_id"]
    if previous["claimed"] is None:
        message = send_week_photo(FLOOD_CHAT_ID,caption,cover,public=True)
        file_id = message["photo"][-1]["file_id"]
        with db:
            db.execute("UPDATE agreement_week SET message_id=?,file_id=? WHERE id=1",
                       (message["message_id"],file_id))
        print("Forum message",message["message_id"],"at",message.get("date"),flush=True)
    if not file_id:
        raise RuntimeError("Unconfirmed forum post. Check the chat before any manual recovery.")
    while time.time()<week["start"]+900:
        with db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT resident FROM agreement_delivery WHERE status='queued' LIMIT 1").fetchone()
            if not row:
                break
            uid = row[0]
            eligible = db.execute(WEEK_AUDIENCE+" AND p.id=?",(uid,)).fetchone()
            db.execute("UPDATE agreement_delivery SET status=? WHERE resident=?",
                       ("unconfirmed" if eligible else "skipped",uid))
        if not eligible:
            continue
        try:
            send_week_photo(uid,caption,file_id)
            status = "sent"
        except HTTPError as exc:
            status = "unavailable" if exc.code in (400,403) else "error"
        except (OSError,HTTPException,ValueError,KeyError):
            status = "unconfirmed"
        with db:
            db.execute("UPDATE agreement_delivery SET status=? WHERE resident=?",(status,uid))
        time.sleep(.07)
    print("Delivery totals",dict(db.execute("SELECT status,count(*) FROM agreement_delivery GROUP BY status")),flush=True)


NEW_YEAR_GROUP = CARD_PATH.with_name("new-year-group.jpg")
NEW_YEAR_PRIVATE = CARD_PATH.with_name("new-year-private.jpg")
NEW_YEAR_COMMAND = "/s_novym_godom"
NEW_YEAR_TITLE = "С Новым годом!"
NEW_YEAR_AUTHOR = "@egor_vubni"
NEW_YEAR_NOTE = (
    "Ребят, всех с новым, 2027 годом! 🥳\n\n"
    "Хочу сказать вам большое спасибо за то, что поддерживали мои идеи и инициативы "
    "других студентов. Для нас это правда очень важно 🫶\n\n"
    "И отдельное спасибо всем, кто пользовался ботом. Понимаю, что сейчас он нужен уже "
    "не так часто, но надеюсь, что его поздравления ещё не раз дадут нам повод написать "
    "друг другу что-нибудь приятное и сделают наш чат чуточку теплее.\n\n"
    "Всех с Новым годом! ❤️"
)
NEW_YEAR_CAPTION = (
    f"🎄 {NEW_YEAR_TITLE}\n\n\n"
    "Пусть в 2027-м у каждого из нас будут люди, с которыми даже в общаге чувствуешь себя как дома. "
    "Чтобы всегда было к кому зайти на чай и кому написать «Я в магазине, тебе что взять?» ❤️\n\n\n"
    f"💌 Пару слов от {NEW_YEAR_AUTHOR}\n\n{NEW_YEAR_NOTE}\n\n\n"
    f"Обнимаем, соседи из Диска 🫂\n\n{NEW_YEAR_COMMAND}"
)


def new_year_entities():
    """Telegram offsets count UTF-16 code units, including the emoji before each section."""
    def entity(kind, text):
        start = NEW_YEAR_CAPTION.index(text)
        return dict(type=kind,offset=len(NEW_YEAR_CAPTION[:start].encode("utf-16-le"))//2,
                    length=len(text.encode("utf-16-le"))//2)
    return [entity("bold",NEW_YEAR_TITLE),entity("mention",NEW_YEAR_AUTHOR),
            entity("blockquote",NEW_YEAR_NOTE),entity("bot_command",NEW_YEAR_COMMAND)]


NEW_YEAR_BUTTONS = [
    [{"text":"🍊 Открытка в личку до 00:30 МСК", "url":"https://t.me/disk_new_bot?start=newyear2027"}],
]
FORTUNES = (
    "Однажды ты выйдешь за хлебом, встретишь соседей и вернёшься с билетами в другой город.",
    "На экзамене тебе достанется именно та тема, которую вы накануне разбирали с друзьями.",
    "В этом году у тебя появится коронное блюдо. Соседи будут узнавать его по запаху ещё в лифте.",
    "В один прекрасный понедельник ты проснёшься за минуту до будильника и увидишь «Первую пару отменили».",
    "Твоё «Давайте как-нибудь соберёмся» в этом году получит точную дату, время и билеты.",
    "Песню, которую ты впервые услышишь за стенкой, к лету будете петь всем блоком.",
    "В этом году тебе вернут все контейнеры. Один даже с пирогом.",
    "Человек, с которым вы пока только киваете друг другу в лифте, к лету будет знать все твои мемы.",
    "Весной вы с соседями придумаете на кухне такой проект, что к лету на защите будете спорить, чья это была идея.",
    "В день, когда тебе особенно захочется домой, кто-то из соседей приготовит блюдо из твоего детства.",
    "Одна из лучших фотографий года получится случайно, пока вы будете настраивать таймер.",
    "Тебе достанется последняя долька мандарина. А потом выяснится, что в пакете ещё целый килограмм.",
    "В этом году хотя бы один дедлайн будет встречен в пижаме. Всё уже сдано, а ты выбираешь фильм.",
    "Короткая прогулка вокруг Диска однажды закончится завтраком на другом конце Москвы.",
    "Скоро у вас появится своя традиция. Начнётся она с фразы «А давайте теперь так каждую пятницу?»",
    "Тот самый потерянный носок найдётся. У него, как и у тебя, будет что рассказать про этот год.",
)


def new_year_private(name, post_id):
    first = (name.split() or [""])[0][:36]
    greeting = html.escape(first)+", с Новым годом!" if first else "С Новым годом!"
    caption = (f"🎄 <b>{greeting}</b>\n\n\n"
               "Желаем тебе в новом году побольше вечеров, когда от смеха приходится ставить кружку на стол. "
               "И пусть всегда будет с кем так смеяться ❤️\n\n"
               "Обнимаем, соседи из Диска 🫂\n\n\n"
               "🍊 На подоконнике три мандарина. Выбирай любой, в каждом своё предсказание!")
    buttons = [[{"text":"🍊 "+label,"callback_data":f"ny27:{i}"}
                for i,label in enumerate(("Левый","Средний","Правый"))],
               [{"text":"🎆 Поздравить соседей в чате","url":f"https://t.me/c/4313254279/{post_id}"}]]
    return caption, buttons


def new_year_answer(uid, data):
    if data in ("ny27:0","ny27:1","ny27:2"):
        return "🍊 "+FORTUNES[(uid*3+int(data[-1]))%len(FORTUNES)]


def answer_button(query):
    uid = query.get("from",{}).get("id")
    if not query.get("id") or type(uid) is not int or uid<=0:
        return
    text = new_year_answer(uid,query.get("data"))
    try:
        call("answerCallbackQuery",callback_query_id=query["id"],request_timeout=5,
             **({"text":text,"show_alert":True} if text else {}))
    except HTTPError as err:
        if err.code not in (400,403):  # Expired callbacks must not block polling.
            raise


# Match the existing notification switch. New profiles get an explicit opt-out on join.
NEW_YEAR_AUDIENCE = """SELECT p.id,p.name FROM people p
    WHERE p.id>0 AND NOT EXISTS (SELECT 1 FROM activity WHERE resident=p.id AND kind='telegram' AND enabled=0)
      AND NOT EXISTS (SELECT 1 FROM testers WHERE telegram_id=p.id)
      AND (SELECT count(*) FROM activity WHERE resident=p.id
           AND kind IN ('neighbor','agreement') AND enabled=0)<2"""


def preview_new_year():
    caption, buttons = new_year_private("Саша",1)
    for path, text, keyboard in ((NEW_YEAR_GROUP, NEW_YEAR_CAPTION, NEW_YEAR_BUTTONS),
                                 (NEW_YEAR_PRIVATE, caption, buttons)):
        print(path.name, path.stat().st_size, "байт\n"+text)
        for row in keyboard:
            print("  ".join("["+button["text"]+"]" for button in row))
        print()
    print(new_year_answer(1,"ny27:0"))
    if not server.DEMO and Path(server.DB).is_file() and Path(server.DB).stat().st_size:
        with closing(server.connect()) as db:
            print("Получателей в личке:",db.execute("SELECT count(*) FROM ("+NEW_YEAR_AUDIENCE+")").fetchone()[0])


def new_year_window(seconds=1800):
    return not server.DEMO and 0 <= time.time()-server.NEW_YEAR_START < seconds


def send_new_year_private(db, uid, *, requested_by=None):
    """A tap on the group link can claim a queued card before the automatic sender."""
    def recipient():
        return db.execute(NEW_YEAR_AUDIENCE+" AND p.id=?",(uid,)).fetchone()

    def allowed():
        if not new_year_window():
            return False
        if requested_by is not None and not db.execute("SELECT 1 FROM people WHERE id=?",(uid,)).fetchone():
            return True
        return recipient() is not None

    with db:
        db.execute("BEGIN IMMEDIATE")
        post = db.execute("SELECT message_id,private_photo FROM new_year_2027 WHERE singleton=1").fetchone()
        if not post or not post["message_id"] or uid<=0 or not new_year_window():
            return False
        if requested_by is not None and not allowed():
            return False
        claimed = db.execute("""UPDATE new_year_delivery SET status='unconfirmed'
                                WHERE resident=? AND status='queued'""",(uid,)).rowcount
        name = requested_by
        if requested_by is None:
            if not claimed:
                return False
            person = recipient()
            if not person or not new_year_window():
                db.execute("UPDATE new_year_delivery SET status='skipped' WHERE resident=?",(uid,))
                return False
            name = person["name"]
    caption, buttons = new_year_private(name or "",post["message_id"])
    photo = post["private_photo"] or NEW_YEAR_PRIVATE.read_bytes()
    file_id = None
    try:
        result = send_postcard(uid,caption,photo,buttons,silent=True,
                               send_allowed=allowed)
        status = "sent" if result else "skipped"
        if (result and not post["private_photo"] and isinstance(result.get("photo"),list)
                and result["photo"] and isinstance(result["photo"][-1],dict)):
            file_id = result["photo"][-1].get("file_id")
    except HTTPError as exc:
        status = "unavailable" if exc.code in (400,403) else "error"
    except (OSError,HTTPException,ValueError,TypeError,KeyError):
        status = "unconfirmed"
    with db:
        if claimed:
            db.execute("UPDATE new_year_delivery SET status=? WHERE resident=?",(status,uid))
        if isinstance(file_id,str) and file_id:
            db.execute("UPDATE new_year_2027 SET private_photo=? WHERE singleton=1",(file_id,))
    return True


def broadcast_new_year(db):
    """One Moscow midnight. Claim before network I/O and never replay ambiguous deliveries."""
    if not new_year_window():
        raise ValueError("New Year launch is only available on 1 January 2027 at 00:00–00:30 Moscow")
    verify_forum()
    cover = NEW_YEAR_GROUP.read_bytes()
    NEW_YEAR_PRIVATE.stat()
    with db:
        db.execute("BEGIN IMMEDIATE")
        previous = db.execute("SELECT message_id FROM new_year_2027 WHERE singleton=1").fetchone()
        if not previous:
            if not new_year_window(60):
                raise ValueError("Missed New Year midnight")
            db.execute("INSERT INTO new_year_2027(singleton) VALUES (1)")
            db.execute("INSERT INTO new_year_delivery(resident) SELECT id FROM ("+NEW_YEAR_AUDIENCE+")")
    if not previous:
        if not new_year_window(60):
            raise ValueError("Missed New Year launch")
        message = send_postcard(FLOOD_CHAT_ID,NEW_YEAR_CAPTION,cover,NEW_YEAR_BUTTONS,
                                silent=True,entities=new_year_entities(),send_allowed=lambda: new_year_window(60))
        if not message:
            raise RuntimeError("New Year window closed during rate limit")
        with db:
            db.execute("UPDATE new_year_2027 SET message_id=? WHERE singleton=1",(message["message_id"],))
        print("New Year forum message",message["message_id"],flush=True)
    elif not previous["message_id"]:
        raise RuntimeError("Unconfirmed New Year post. Check the forum before any manual recovery.")
    while new_year_window():
        row = db.execute("SELECT resident FROM new_year_delivery WHERE status='queued' LIMIT 1").fetchone()
        if not row:
            break
        if send_new_year_private(db,row["resident"]):
            time.sleep(.08)
    print("New Year totals",dict(db.execute("SELECT status,count(*) FROM new_year_delivery GROUP BY status")),flush=True)


def run():
    if not URL:
        raise SystemExit("Set APP_URL")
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
            for update in call("getUpdates",offset=offset,timeout=1 if backlog else 25,
                               allowed_updates=["message","callback_query"]):
                if "callback_query" in update:
                    answer_button(update["callback_query"])
                    offset = update["update_id"]+1
                    continue
                msg = update.get("message",{})
                command = (msg.get("text","").split() or [""])[0].split("@")[0]
                if msg.get("chat",{}).get("type") == "private" and command in ("/start","/birthday"):
                    if command=="/start" and msg["text"].split()[1:]==["newyear2027"]:
                        with closing(server.connect()) as db:
                            send_new_year_private(db,msg["chat"]["id"],requested_by=msg.get("from",{}).get("first_name",""))
                        offset = update["update_id"]+1
                        continue
                    if command=="/birthday":
                        buttons = [[{"text":"Настроить поздравление","web_app":{"url":app_target("birthday")}}]]
                    else:
                        buttons = [[{"text":"Найти соседей","web_app":{"url":URL}}]]
                        agreement_hint = "Открой «Договорённости», чтобы посмотреть правила совместной жизни."
                        try:
                            with closing(server.connect()) as db, db:
                                server.record_visit(db,msg["chat"]["id"],"start")
                                week = server.agreement_week(db)
                                agreement_hint = ("Приём ответов завершён. В «Договорённостях» можно посмотреть итоги и контакты социальных педагогов."
                                    if week["closed"] else f'В «Договорённостях» можно предложить правило или ответить соседям до <b>{week["label"]}</b>.')
                        except sqlite3.Error:
                            print("Usage counters unavailable",flush=True)
                        buttons.append([{"text":"Договорённости","web_app":{"url":app_target("agreements")}}])
                        if msg["text"].split()[1:]==["agreements"]:
                            buttons.reverse()
                    try:
                        call("sendMessage",chat_id=msg["chat"]["id"],
                             parse_mode="HTML",
                             text=("Если дату взяли из Telegram или таблицы соседей, на открытке во «Флудилке» по умолчанию будет доступная боту аватарка. В настройках можно убрать фото, изменить дату или отключить поздравления."
                                   if command == "/birthday" else "<b>Кто живёт рядом?</b> 👋\n\n"
                                   f"Укажи свою комнату, чтобы найти соседей. {agreement_hint}\n\n"
                                   "Для <b>A · 302а</b> выбери A, введи 302 и отметь a.\n\n"
                                   f'<a href="{html.escape(URL.rstrip("/") + "/rules")}">Правила и помощь</a> · '
                                   f'<a href="{html.escape(URL.rstrip("/") + "/privacy")}">О данных</a>'),
                             reply_markup={"inline_keyboard":buttons})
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
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--agreements-launch",choices=("preview","enqueue"))
    mode.add_argument("--agreement-week",choices=("preview","send"))
    mode.add_argument("--new-year",choices=("preview","send"))
    args = parser.parse_args()
    if args.new_year=="preview":
        preview_new_year()
    elif not TOKEN and "preview" not in (args.agreement_week,args.agreements_launch):
        parser.error("Set BOT_TOKEN")
    elif args.new_year=="send":
        with closing(server.connect()) as db:
            broadcast_new_year(db)
    elif args.agreement_week:
        with closing(server.connect()) as db:
            broadcast_week(db,send=args.agreement_week=="send")
    elif args.agreements_launch:
        with closing(server.connect()) as db:
            print("Получателей:",launch_agreements(db,enqueue=args.agreements_launch=="enqueue"))
    else:
        run()
