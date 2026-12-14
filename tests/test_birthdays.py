import os
import sys
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import server
with patch.dict(os.environ, BOT_TOKEN="test", APP_URL="https://example.org"):
    import bot


class BirthdayTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for override in (patch.object(server,"DB",str(Path(tmp.name)/"test.sqlite")),
                         patch.object(server,"ADMIN_TELEGRAM_ID",10)):
            override.start()
            self.addCleanup(override.stop)
        server.setup()
        self.db = server.connect()
        self.addCleanup(self.db.close)
        for uid in (1,2):
            self.api(uid,"join",wing="A",num=305,side="a",capacity=2,consent=server.POLICY_VERSION)

    def api(self,uid,route,**data):
        with self.db:
            return server.api(self.db,route,data,{"id":uid,"first_name":"Егор"})

    def test_privacy(self):
        for invalid in ("31.04","12.12.2000","00.01",None):
            with self.assertRaises(server.Problem):
                self.api(1,"birthday",birthday=invalid)
        with self.assertRaises(server.Problem):
            self.api(3,"birthday",birthday="12.12")
        self.api(1,"birthday",birthday="12.12")
        self.assertEqual(self.api(1,"state")["birthday"],"12.12")
        self.assertNotIn("12.12",str(self.api(2,"state")))
        self.api(1,"birthday",birthday="")
        self.assertEqual(self.api(1,"state")["birthday"],"")
        self.api(1,"birthday",birthday="12.12")
        self.api(1,"remove-profile")
        self.assertIsNone(self.db.execute("SELECT * FROM birthdays").fetchone())

    @patch.object(bot,"call")
    @patch.object(bot,"FLOOD_CHAT_ID",-123)
    def test_delivery(self,telegram):
        chat = dict(id=-123,type="supergroup",is_forum=True)
        telegram.return_value=chat
        self.api(1,"birthday",birthday="29.02")
        for dt in (datetime(2027,2,27,23,59),datetime(2028,2,28,11)):
            bot.congratulate(self.db,dt)
        telegram.assert_not_called()
        for year,day in ((2027,28),(2028,29)):
            for hour in (0,1):
                bot.congratulate(self.db,datetime(year,2,day,hour))
        sent=[c for c in telegram.call_args_list if c.args[0]=="sendPhoto"]
        self.assertEqual(len(sent),2)
        self.assertEqual(sent[0].kwargs["chat_id"],-123)
        self.assertTrue(all("message_thread_id" not in c.kwargs for c in sent))
        self.assertIn("Егор",sent[0].kwargs["caption"])


    @patch.object(bot,"call")
    @patch.object(bot,"FLOOD_CHAT_ID",-123)
    def test_shared_card(self,telegram):
        telegram.return_value=dict(id=-123,type="supergroup",is_forum=True)
        for uid in (1,2):
            with self.db:
                server.api(self.db,"birthday",dict(birthday="12.12",shareRoom=uid==1,shareTag=uid==1,address=["A",305,"a"]),
                           dict(id=uid,first_name="Егор",username="one_user" if uid==1 else "private_user"))
        with self.db:
            self.db.execute("UPDATE people SET name='A <B>',username='one_user' WHERE id=1")
            self.db.execute("UPDATE people SET username='private_user' WHERE id=2")
        for _ in range(2):
            bot.congratulate(self.db,datetime(2026,12,12))
        cards=[c.kwargs for c in telegram.call_args_list if c.args[0]=="sendPhoto"]
        self.assertEqual(len(cards),1)
        caption=cards[0]["caption"]
        self.assertIn("A &lt;B&gt;",caption)
        self.assertIn("@one_user",caption)
        self.assertEqual(caption.count("A · 305a"),1)
        self.assertIn("Егор",caption)
        self.assertNotIn("private_user",caption)
        self.assertEqual(cards[0]["photo"],"attach://card")

    @patch.object(bot,"call")
    @patch.object(bot,"FLOOD_CHAT_ID",-123)
    def test_old_combined_choice_and_separate_room_choice(self,telegram):
        telegram.return_value=dict(id=-123,type="supergroup",is_forum=True)
        with self.db:
            self.db.execute("INSERT INTO birthdays(id,day_month,share_room) VALUES(1,'12.12',1)")
        self.assertFalse(self.api(1,"state")["shareRoom"])
        with self.assertRaises(server.Problem):
            self.api(1,"birthday",birthday="12.12",shareRoom=True)
        bot.congratulate(self.db,datetime(2026,12,12))
        first=telegram.call_args_list[-1].kwargs["caption"]
        self.assertIn("Егор",first)
        self.assertNotIn("305",first)
        with self.db:
            server.api(self.db,"birthday",dict(birthday="12.12",shareRoom=True,shareTag=False,address=["A",305,"a"]),
                       dict(id=1,first_name="Егор",username="test_user"))
            self.db.execute("UPDATE people SET username='test_user' WHERE id=1")
        bot.congratulate(self.db,datetime(2027,12,12))
        second=telegram.call_args_list[-1].kwargs["caption"]
        self.assertIn("A · 305a",second)
        self.assertNotIn("@test_user",second)

    @patch.object(bot,"call")
    def test_only_configured_forum(self,telegram):
        self.api(1,"birthday",birthday="12.12")
        now=datetime(2026,12,12)
        with patch.object(bot,"FLOOD_CHAT_ID",0):
            bot.congratulate(self.db,now)
            telegram.assert_not_called()
        with patch.object(bot,"FLOOD_CHAT_ID",-123):
            for chat in [dict(id=-123,type="supergroup",is_forum=False),
                         dict(id=-124,type="supergroup",is_forum=True)]:
                telegram.return_value=chat
                bot.congratulate(self.db,now)
        self.assertEqual([c.args[0] for c in telegram.call_args_list],["getChat","getChat"])


if __name__ == "__main__":
    unittest.main()
