"""Admin statistics and Telegram file delivery with synthetic residents."""
import csv
import io
import json
import os
import sys
import tempfile
import time
import unittest
import zipfile
from email import policy
from email.parser import BytesParser
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError
from xml.etree import ElementTree as ET

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import server
with patch.dict(os.environ,BOT_TOKEN="fixture",APP_URL="https://example.test"):
    import bot


class ReportTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for override in (patch.multiple(server,DB=tmp.name+"/db",TOKEN="fixture",ADMIN_TELEGRAM_ID=10,DEMO=False),
                         patch.object(bot,"TOKEN","fixture"), patch.object(bot,"urlopen")):
            self.outbound = override.start()
            self.addCleanup(override.stop)
        server.setup()
        self.db = server.connect()
        self.addCleanup(self.db.close)
        self.join(10,num=303)
        self.join(1, name=' =SUM(2;3)')
        self.join(2)
        self.join(3,side="b")
        self.join(4,wing="B")
        self.export = dict(format="csv",section="people",confirm=True)

    def call(self, uid, route, **data):
        with self.db:
            return server.api(self.db,route,data,{"id":uid,"first_name":f"Тест {uid}"})

    def join(self, uid, wing="A", num=305, side="a", name=None):
        with self.db:
            server.api(self.db,"join",dict(wing=wing,num=num,side=side,capacity=3,consent=server.POLICY_VERSION),
                       dict(id=uid,first_name=name or f"Жилец {uid}",username=f"student_{uid}"))

    def agree(self, uid, topic, num=305, side="a", **fields):
        scope="room" if num==303 or topic<4 else "block"
        return self.call(uid,"agreements",address=["A",num,side],scope=scope,topic=topic,format=2,**fields)["items"][topic]

    def stats(self, **filters):
        return self.call(10,"admin-stats",filters=filters)

    def test_scopes_and_current_votes_only(self):
        p = self.agree(1,0,action="propose",text="Личная формулировка")
        self.agree(2,0,action="confirm",revision=p["revision"])
        self.agree(3,4,side="b",action="propose",choices=[1,1])
        with self.db:
            self.db.execute("INSERT INTO agreements VALUES ('A',305,'block',7,'[0,0]',NULL,'old','[1,2,3]')")
            self.db.execute("UPDATE resident_privacy SET consent_at=NULL WHERE id=2")
        report = self.stats()
        self.assertNotIn("Личная формулировка",str(report))
        self.assertNotIn(p["revision"],str(report))
        self.assertEqual(len(report["topics"]),7)
        self.assertEqual(report["topics"][0]["votes"],2)
        self.assertEqual(report["topics"][4]["pending"],2)
        self.assertEqual(report["topics"][0]["groups"],1)
        self.assertEqual(report["summary"]["unknown"],1)
        self.assertEqual(sum(r["registrations"] for r in report["days"]),4)
        self.assertEqual(report["summary"]["active"],3)
        self.assertEqual(report["summary"]["alone"],2)
        self.assertEqual(report["summary"]["total"],5)
        self.assertEqual(self.stats(topic=4,answer="pending",query="@student_2")["people"][0]["id"],2)
        self.assertEqual(self.stats(query="А · 305б")["people"][0]["eligible"],3)
        self.assertEqual(self.stats(status="waiting")["summary"],report["summary"])
        a = self.stats(wing="A",floor=3)
        self.assertIsNone(a["reach"])
        self.assertEqual(a["summary"]["total"],4)
        self.assertEqual(self.stats(wing="A",floor=2)["people"],[])
        self.assertEqual(self.stats(wing="B")["topics"][0]["groups"],0)
        self.assertEqual(len(a["groups"]),4)
        changed = self.agree(2,0,action="propose",text="Новый вариант",revision=p["revision"])
        self.assertEqual(self.stats(topic=0,answer="confirmed")["people"][0]["id"],2)
        self.agree(2,0,action="withdraw",revision=changed["revision"])
        self.assertEqual(self.stats()["topics"][0]["votes"],0)
        self.assertFalse(self.stats(topic=0,answer="confirmed")["people"])
        self.call(3,"remove-profile")
        self.assertEqual(self.stats()["topics"][4]["votes"],0)
        self.assertEqual(self.stats()["summary"]["total"],4)

    def test_single_room_and_personal_vs_collective_completion(self):
        self.join(5,num=303)
        for topic in range(7):
            p = self.agree(5,topic,num=303,action="propose",text="Самостоятельная комната")
            if topic<6:
                self.agree(10,topic,num=303,action="confirm",revision=p["revision"])
        self.assertEqual([p["id"] for p in self.stats(status="full")["people"]],[5])
        self.assertEqual(self.stats()["summary"]["agreed"],0)
        self.agree(10,6,num=303,action="confirm",revision=p["revision"])
        data = self.stats(status="agreed")
        self.assertEqual(data["summary"]["agreed"],2)
        self.assertEqual(data["summary"]["readyRooms"],1)
        self.assertEqual(data["summary"]["readyBlocks"],0)
        self.assertEqual([p["room"] for p in data["people"]],["303","303"])
        self.assertEqual(data["people"][0]["answers"],["agreed"]*7)
        for topic in range(4,7):
            self.agree(3,topic,side="b",action="propose",text="Предложение")
        self.assertEqual(len(self.stats(status="available")["people"]),3)
        self.assertEqual(len(self.stats(status="full")["people"]),2)
        self.assertEqual(self.stats(status="partial")["people"][0]["eligible"],3)

    def test_usage_deduplication_retention_and_removal(self):
        self.call(45,"state")
        self.call(45,"state")
        self.call(2,"state")
        with self.db:
            for uid in (45,45,46):
                server.record_visit(self.db,uid,"start")
            self.db.execute("UPDATE usage_since SET day=?", (server.local_day(time.time()-31*86400).isoformat(),))
            self.db.execute("INSERT INTO daily_visits VALUES ('2001-01-01',x'FF','start')")
            server.expire_profiles(self.db,int(time.time()))
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM daily_visits").fetchone()[0],4)
        result=self.stats()
        self.assertEqual(result["reach"]["unique"],3)
        self.assertEqual(result["reach"]["start"],2)
        self.assertEqual(result["reach"]["app"],2)
        self.assertEqual(result["days"][-1]["app"],2)
        self.call(2,"remove-profile")
        self.assertEqual(self.stats()["reach"]["unique"],2)
        self.assertFalse(self.db.execute("SELECT 1 FROM daily_visits WHERE visitor=?",(server.visitor_key(2),)).fetchone())

    def test_reject_unauthorized_requests_and_arbitrary_recipients(self):
        with self.db:
            self.db.execute("INSERT INTO testers VALUES('tester',20,'A',305,'a')")
        for route in ("admin-stats","admin-export"):
            for uid in (1,20,99):
                with self.assertRaises(server.Problem) as denied:
                    self.call(uid,route,**self.export)
                self.assertEqual(denied.exception.status,403)
            with patch.object(server,"DEMO",True),self.assertRaises(server.Problem):
                self.call(10,route,**self.export)
        for change in (dict(chat_id=-1),dict(confirm=False),dict(section="all"),dict(format="xlsx"),
                       dict(filters={"floor":False}),dict(filters={"topic":7}),dict(filters={"answer":"pending"}),
                       dict(filters={"wing":"Z"}),dict(filters={"query":"x"*121}),dict(filters={"telegram":123})):
            with self.assertRaises(server.Problem) as bad:
                self.call(10,"admin-export",**(self.export|change))
            self.assertEqual(bad.exception.status,400)
        self.outbound.assert_not_called()

    def test_xlsx_and_csv_cover_all_sections_without_free_text(self):
        self.agree(1,0,action="propose",text="Тайна соседей")
        report = self.stats()
        file = bot.report_file(report,"xlsx","all")
        with zipfile.ZipFile(io.BytesIO(file)) as book:
            self.assertIsNone(book.testzip())
            self.assertNotIn("Тайна соседей",b"".join(book.read(path) for path in book.namelist()).decode())
            for i,section in enumerate(bot.REPORT_HEADERS,1):
                sheet = ET.fromstring(book.read(f"xl/worksheets/sheet{i}.xml"))
                self.assertFalse(sheet.findall(".//{*}f"))
                rows = sheet.find("{*}sheetData")
                self.assertEqual([cell.findtext("{*}v") for cell in rows[4]][1:],list(bot.REPORT_HEADERS[section]))
                csv_text = bot.report_file(report,"csv",section).decode("utf-8-sig")
                self.assertNotIn("Тайна соседей",csv_text)
                table = list(csv.reader(io.StringIO(csv_text),delimiter=";"))
                self.assertEqual(len(table),len(rows)-4)
                self.assertTrue(all(len(r)==len(table[0]) for r in table))
                if section=="people":
                    self.assertIn("' =SUM(2;3)",csv_text)
                    self.assertIn('t="inlineStr"',book.read("xl/worksheets/sheet2.xml").decode())
        self.assertEqual(bot.csv_value("\t@x"),"' @x")

    def test_real_multipart_request_with_mocked_telegram_and_rate_limit(self):
        def receive(req,timeout):
            self.assertFalse(self.db.in_transaction)
            self.assertTrue(req.full_url.endswith("/sendDocument"))
            msg = BytesParser(policy=policy.default).parsebytes(
                b"Content-Type: "+req.headers["Content-type"].encode()+b"\r\n\r\n"+req.data)
            parts = {p.get_param("name",header="Content-Disposition"):p for p in msg.iter_parts()}
            self.assertEqual(parts["chat_id"].get_payload(),"10")
            self.assertNotIn("message_thread_id",parts)
            doc = parts["document"]
            self.assertTrue(doc.get_filename().endswith(".csv"))
            self.assertEqual(doc.get_content_type(),"text/csv")
            text = doc.get_payload(decode=True).decode("utf-8-sig")
            self.assertIn("student_2",text)
            self.assertNotIn("student_1",text)
            self.assertNotIn("student_3",text)
            return io.BytesIO(json.dumps(dict(ok=True,result=dict(message_id=7,chat=dict(type="private",id=10)))).encode())
        self.outbound.side_effect=receive
        data=self.export|dict(filters=dict(query="student_2"))
        self.assertEqual(self.call(10,"admin-export",**data),{"ok":True})
        with self.assertRaises(server.Problem) as repeated:
            self.call(10,"admin-export",**data)
        self.assertEqual(repeated.exception.status,429)
        self.outbound.assert_called_once()

    def test_no_retry_after_ambiguous_delivery_or_rejection(self):
        for error,status in ((TimeoutError(),502),(HTTPError("test",403,"",{},None),403),(ValueError(),502)):
            self.outbound.reset_mock()
            self.outbound.side_effect=error
            with self.db:
                self.db.execute("DELETE FROM export_limit")
            with self.assertRaises(server.Problem) as failed:
                self.call(10,"admin-export",confirm=True,format="xlsx",section="all")
            self.assertEqual(failed.exception.status,status)
            self.outbound.assert_called_once()
            self.assertIn(b"disk-all-",self.outbound.call_args.args[0].data)
            self.assertIn(b".xlsx",self.outbound.call_args.args[0].data)


if __name__=="__main__":
    unittest.main()
