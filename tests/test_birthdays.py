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
    def test_delivery(self,telegram):
        chat = dict(id=-123,type="supergroup",title=bot.GROUP)
        bot.bind_group({"chat":chat,"from":{"id":2}})
        telegram.assert_not_called()
        bot.bind_group({"chat":chat,"from":{"id":10}})
        telegram.reset_mock()
        telegram.return_value=chat
        self.api(1,"birthday",birthday="29.02")
        for dt in (datetime(2027,2,27,23,59),datetime(2028,2,28,11)):
            bot.congratulate(self.db,dt)
        telegram.assert_not_called()
        for year,day in ((2027,28),(2028,29)):
            for hour in (0,1):
                bot.congratulate(self.db,datetime(year,2,day,hour))
        sent=[c for c in telegram.call_args_list if c.args[0]=="sendMessage"]
        self.assertEqual(len(sent),2)
        self.assertEqual(sent[0].kwargs["chat_id"],-123)
        self.assertIn("Егор",sent[0].kwargs["text"])


if __name__ == "__main__":
    unittest.main()
