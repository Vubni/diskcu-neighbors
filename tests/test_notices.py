"""Private notifications, exercised without connecting to Telegram."""
import io
import os
import sqlite3
import tempfile
import time
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError

import server
with patch.dict(os.environ, BOT_TOKEN="fixture", APP_URL="https://example.test/"):
    import bot


class NoticeTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for setting in (patch.multiple(server, DB=str(Path(tmp.name)/"test.sqlite"), DEMO=False),
                        patch.object(bot, "URL", "https://example.test/app?lang=ru")):
            setting.start()
            self.addCleanup(setting.stop)
        server.setup()
        self.db = server.connect()
        self.addCleanup(self.db.close)
        self.join(1)
        self.join(2)
        with self.db:
            self.db.execute("DELETE FROM activity")

    def api(self, uid, route="activity", **data):
        with self.db:
            return server.api(self.db,route,data,{"id":uid,"first_name":"Имя"})

    def join(self, uid, side="a", num=305):
        return self.api(uid,"join",wing="A",num=num,side=side,capacity=3,consent=server.POLICY_VERSION)

    def act(self, uid, topic, scope="room", side="a", num=305, **data):
        result = self.api(uid,"agreements",address=["A",num,side],scope=scope,topic=topic,format=2,**data)
        return result["items"].get(topic)

    def finish(self, topic, scope="room", num=305):
        revision=self.act(1,topic,scope,num=num,action="propose",text="секрет")["revision"]
        self.act(2,topic,scope,num=num,action="confirm",revision=revision)
        return revision

    def deliver(self, delta=60, **kwargs):
        now=int(time.time())+delta
        with patch.object(time,"time",return_value=now), closing(server.connect()) as db:
            return bot.deliver_notices(db,**kwargs)

    @patch.object(bot,"call")
    def test_completion_and_duplicate_confirmation(self, send):
        for topic in range(3):
            self.finish(topic)
        self.deliver()
        send.assert_not_called()
        rev=self.finish(3)
        token=self.api(2)["agreement"]["unread"]
        self.act(2,3,action="confirm",revision=rev)
        self.assertEqual(self.api(2)["agreement"]["unread"],token)
        server.setup()
        self.deliver()
        self.deliver()
        self.assertCountEqual([x.kwargs["chat_id"] for x in send.call_args_list],[1,2])
        for sent in send.call_args_list:
            self.assertIn("договорились",sent.kwargs["text"])
            self.assertNotIn("секрет",str(sent))
            self.assertNotIn("305",str(sent))
            btn=sent.kwargs["reply_markup"]["inline_keyboard"][0][0]
            self.assertEqual(btn["style"],"success")
            self.assertEqual(btn["web_app"]["url"],"https://example.test/app?lang=ru&open=room")
        self.act(2,3,action="propose",revision=rev,text="правка")
        self.assertEqual(self.api(1)["agreement"]["event"],"change")
        self.assertIsNone(self.api(2)["agreement"]["unread"])
        self.assertEqual(self.api(1,"state")["agreementProgress"]["room"]["done"],3)

    @patch.object(bot,"call")
    def test_block_and_room_separate_final_events(self, send):
        self.join(3,"b")
        self.api(3,kind="telegram",enabled=True)
        for topic in range(4):
            self.finish(topic)
        self.assertNotIn("agreement",self.api(3))
        for topic in range(4,7):
            rev=self.finish(topic,"block")
            self.assertNotEqual(self.api(3)["block"]["event"],"ready")
            self.act(3,topic,"block","b",action="confirm",revision=rev)
        for uid in (1,2,3):
            self.assertEqual(self.api(uid)["block"]["event"],"ready")
        self.deliver()
        self.assertEqual(send.call_count,3)
        for sent in send.call_args_list:
            text=sent.kwargs["text"]
            self.assertIn("в блоке договорились",text)
            self.assertEqual("в комнате договорились" in text,sent.kwargs["chat_id"]!=3)

    @patch.object(bot,"call")
    def test_reset_move_and_deletion_cancel_stale_results(self, send):
        for topic in range(4):
            self.finish(topic)
        self.join(2,num=306)
        self.assertEqual(self.api(1)["agreement"]["event"],"reset")
        self.assertIsNone(self.api(2)["agreement"]["unread"])
        self.deliver()
        self.assertEqual(send.call_count,1)
        self.assertNotIn("договорились",send.call_args.kwargs["text"])
        self.join(3)
        self.api(1,"remove-profile")
        self.assertFalse(self.db.execute("SELECT 1 FROM activity WHERE resident=1").fetchone())

    @patch.object(bot,"call")
    def test_launch_preview_once_and_muting(self,send):
        self.join(3,"b")
        self.api(3,kind="telegram",enabled=True)
        self.join(4,num=306)
        self.api(1,kind="telegram",enabled=False)
        self.assertEqual(bot.launch_agreements(self.db),2)
        self.assertEqual(self.api(3),{"telegram":dict(enabled=True,unread=None)})
        self.assertEqual(bot.launch_agreements(self.db,enqueue=True),2)
        self.assertEqual(bot.launch_agreements(self.db,enqueue=True),0)
        self.assertEqual(self.api(3)["block"]["event"],"launch")
        self.api(2,kind="agreement",enabled=False)
        self.api(2,kind="neighbor",enabled=False)
        self.deliver()
        send.assert_called_once()
        self.assertEqual(send.call_args.kwargs["chat_id"],3)
        self.assertIn("open=block",str(send.call_args))

    @patch.object(bot,"call")
    def test_coalesce_read_mute_and_no_replay(self,send):
        for topic in (0,1):
            self.act(1,topic,action="propose",text="личное")
        self.act(1,6,"block",action="propose",text="любое")
        self.api(2,kind="block",read=self.api(2)["block"]["unread"])
        self.deliver(0)
        send.assert_not_called()
        self.deliver()
        send.assert_called_once()
        self.assertNotIn("личное",str(send.call_args))
        self.assertNotIn("open=block",str(send.call_args))
        self.api(2,kind="telegram",enabled=False)
        self.act(1,2,action="propose",text="личное")
        self.assertTrue(self.api(2)["agreement"]["unread"])
        self.api(2,kind="telegram",enabled=True)
        self.deliver(500)
        send.assert_called_once()

    @patch.object(bot,"call")
    def test_retry_expiry_and_ambiguous_network_result(self,send):
        self.act(1,0,action="propose",text="первый")
        send.side_effect=HTTPError("test",429,"wait",{},io.BytesIO(b'{"parameters":{"retry_after":5}}'))
        with self.assertRaises(HTTPError):
            self.deliver()
        self.deliver()
        send.assert_called_once()
        send.side_effect=TimeoutError()
        self.deliver(120)
        self.deliver(150)
        self.assertEqual(send.call_count,2)
        self.act(1,1,action="propose",text="второй")
        self.deliver(90000)
        self.assertEqual(send.call_count,2)

    def test_legacy_rows_are_readable_but_excluded_from_progress(self):
        with self.db:
            self.db.execute("""INSERT INTO agreements VALUES ('A',305,'a',7,'[0,0]',NULL,'old','[1,2]')""")
        self.assertEqual(self.act(1,7)["count"],2)
        self.assertEqual(self.api(1,"state")["agreementProgress"]["room"]["done"],0)
        with self.assertRaises(server.Problem):
            self.act(1,7,revision="old",action="propose",text="test")
        self.join(1,num=303)
        self.join(2,num=303)
        for topic in range(7):
            self.finish(topic,num=303)
        self.assertEqual(self.api(1)["agreement"]["event"],"ready")
        self.assertEqual(self.api(1,"state")["agreementProgress"]["block"]["total"],0)

    def test_upgrade_preserves_opt_out_and_never_queues_old_unread(self):
        with closing(sqlite3.connect(server.DB)) as db, db:
            db.executescript("""DROP TABLE activity;
                CREATE TABLE activity(resident INTEGER,kind TEXT,enabled INTEGER DEFAULT 1,
                unread TEXT,PRIMARY KEY(resident,kind));
                INSERT INTO activity VALUES (1,'agreement',0,NULL),(2,'neighbor',1,'old');""")
        server.setup()
        self.act(2,5,"block",action="propose",text="посуда")
        self.assertFalse(self.api(1)["block"]["enabled"])
        self.assertEqual(self.api(2)["neighbor"]["unread"],"old")
        self.assertFalse(self.db.execute("SELECT 1 FROM activity WHERE due IS NOT NULL").fetchone())

    @patch.object(bot,"call")
    def test_move_within_block_keeps_block_notice_and_does_not_announce_arrival(self,send):
        self.act(1,6,"block",action="propose",text="продукты")
        original=self.api(2)["block"]["unread"]
        self.join(2,"b")
        self.assertEqual(self.api(2)["block"]["unread"],original)
        self.assertNotIn("neighbor",self.api(1))
        self.api(2,"remove-profile")
        self.assertEqual(self.api(1)["neighbor"]["event"],"left")
        self.deliver()
        send.assert_called_once()
        self.assertEqual(send.call_args.kwargs["chat_id"],1)
        self.assertIn("open=neighbors",str(send.call_args))

    @patch.object(bot,"call")
    def test_blocked_recipient_and_night_delivery(self,send):
        send.side_effect=[HTTPError("test",403,"blocked",{},None),{}]
        bot.launch_agreements(self.db,enqueue=True)
        with patch.object(bot,"datetime") as clock:
            clock.now.return_value.hour=23
            self.deliver()
            self.deliver()
        self.assertEqual(send.call_count,2)
        self.assertTrue(all(c.kwargs["disable_notification"] for c in send.call_args_list))
