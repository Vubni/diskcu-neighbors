"""One-week roommate agreement and scheduled announcement, offline."""
import io
import json
import os
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError

import server
with patch.dict(os.environ,BOT_TOKEN="fixture"):
    import bot


class WeekTest(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        directory=Path(tmp.name)
        config=dict(launch="2026-12-15T15:00:00+03:00",handbook="https://note.cu.ru/at/abc1",
                    staff=[dict(name="Тест",area="Кампус",time="@test")],office="Кабинет",
                    post=dict(title="Заголовок", body=["Вот & текст"], help="См. в "))
        (directory/".env.agreement-week.json").write_text(json.dumps(config))
        (directory/".env.agreement-week.png").write_bytes(b"fixture")
        self.group=-1004313254279
        self.start=1797336000
        self.end=self.start+7*86400
        for override in (patch.multiple(server,DB=str(directory/"test.db"),DEMO=False),
                         patch.multiple(bot,FLOOD_CHAT_ID=self.group,URL="https://diskcu.vubni.ru"),
                         patch.object(time,"sleep"),patch.object(time,"time",return_value=self.start-1)):
            self.clock=override.start()
            self.addCleanup(override.stop)
        server.setup()
        self.db=server.connect()
        self.addCleanup(self.db.close)
        for uid in (1,2,3,4,5):
            self.api(uid,"join",wing="A",num=305,side="a",capacity=3,consent=server.POLICY_VERSION)
        self.query=dict(address=["A",305,"a"],format=2,scope="room",topic=0)

    def api(self,uid,route,**payload):
        with self.db:
            return server.api(self.db,route,payload,dict(id=uid,first_name="Тест"))

    def test_deadline_is_global_and_server_enforced(self):
        state=self.api(1,"state")
        self.assertEqual(state["week"]["start"],self.start)
        self.assertEqual(state["week"]["label"],"22 декабря, 15:00 МСК")
        with self.assertRaises(server.Problem):
            self.api(1,"agreement-news")
        proposal=self.api(1,"agreements",**self.query,action="propose",text="Тишина")
        self.assertEqual(proposal["support"]["staff"][0]["time"],"@test")
        self.clock.return_value=self.start
        self.assertIn("cover",self.api(1,"agreement-news"))
        with self.assertRaises(server.Problem):
            self.api(999,"agreement-news")
        with self.assertRaises(server.Problem):
            self.api(999,"agreements",**self.query)
        self.clock.return_value=self.end-1
        server.setup()
        revision=proposal["items"][0]["revision"]
        self.api(2,"agreements",**self.query,revision=revision,action="confirm")
        self.clock.return_value=self.end
        for scope,topic in (("room",0),("block",4)):
            for action in ("propose","withdraw","confirm"):
                with self.assertRaises(server.Problem) as e:
                    self.api(2,"agreements",**dict(self.query,scope=scope,topic=topic,revision=revision,
                                                   action=action,text="Поздно",week={"closed":False}))
                self.assertEqual(e.exception.status,410)
        read=self.api(3,"agreements",**self.query)
        self.assertTrue(read["week"]["closed"])
        self.assertEqual(read["items"][0]["count"],2)
        self.assertTrue(read["support"])
        with self.assertRaises(server.Problem):
            self.api(3,"agreement-news")
        self.assertEqual(bot.launch_agreements(self.db,enqueue=True),0)
        self.assertIsNone(self.api(3,"activity")["agreement"]["unread"])

    def test_post_once_then_opted_in_residents_only(self):
        for uid in (1,2,3,4):
            self.api(uid,"activity",kind="telegram",enabled=True)
        self.api(3,"activity",kind="agreement",enabled=False)
        photos=[]
        def fake(method,**data):
            if method=="getChat":
                return dict(id=self.group,type="supergroup",is_forum=True)
            if method=="getMe":
                return dict(username="disk_new_bot")
            self.assertEqual(method,"sendPhoto")
            uid=data["chat_id"]
            photos.append(uid)
            if uid==self.group:
                self.assertNotIn("message_thread_id",data)
                self.assertIn("?start=agreements",str(data["reply_markup"]))
                self.assertEqual(data["uploads"]["card"],b"fixture")
                self.assertIn("22 декабря, 15:00 МСК",data["caption"])
                self.api(4,"activity",kind="telegram",enabled=False)
            else:
                self.assertEqual(data["photo"],"file")
                self.assertIn("?open=agreements",str(data["reply_markup"]))
            if uid==2:
                raise HTTPError("test",403,"blocked",{},None)
            return dict(chat={"id":uid},message_id=11,photo=[{"file_id":"file"}])
        with patch.object(bot,"call",side_effect=fake):
            self.clock.return_value=self.start-120
            with self.assertRaises(ValueError):
                bot.broadcast_week(self.db,send=True)
            self.clock.return_value=self.start
            bot.broadcast_week(self.db,send=True)
            bot.broadcast_week(self.db,send=True)
        self.assertEqual(photos,[self.group,1,2])
        self.assertEqual(dict(self.db.execute("SELECT resident,status FROM agreement_delivery")),
                         {1:"sent",2:"unavailable",4:"skipped"})
        self.clock.return_value=self.end
        with self.db:
            server.expire_profiles(self.db,self.end)
        self.assertFalse(self.db.execute("SELECT 1 FROM agreement_delivery").fetchone())

    def test_group_upload_and_private_reuse(self):
        body=lambda uid:io.BytesIO(json.dumps(dict(ok=True,result=dict(
            chat=dict(id=uid),message_id=1,photo=[dict(file_id="abc")]))).encode())
        with patch.object(bot,"urlopen",side_effect=[body(self.group),body(1)]) as network:
            bot.send_week_photo(self.group,"Тест",b"fixture-png",public=True)
            bot.send_week_photo(1,"Тест","abc")
        upload,private=(call.args[0] for call in network.call_args_list)
        self.assertIn(b"fixture-png",upload.data)
        self.assertNotIn(b"message_thread_id",upload.data)
        self.assertEqual(json.loads(private.data)["photo"],"abc")

    def test_no_repeat_on_ambiguous_group_response(self):
        self.clock.return_value=self.start
        group=dict(id=self.group,type="supergroup",is_forum=True)
        account=dict(username="disk_new_bot")
        with patch.object(bot,"call",side_effect=[group,account,TimeoutError(),group,account]) as send:
            with self.assertRaises(TimeoutError):
                bot.broadcast_week(self.db,send=True)
            with self.assertRaises(RuntimeError):
                bot.broadcast_week(self.db,send=True)
            self.assertEqual(sum(call.args[0]=="sendPhoto" for call in send.call_args_list),1)
