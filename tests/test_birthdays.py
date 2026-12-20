import io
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
    def test_block_only_profile_is_excluded_from_public_birthday(self,telegram):
        telegram.return_value = dict(id=-123,type="supergroup",is_forum=True)
        for uid in (1,2):
            self.api(uid,"birthday",birthday="12.12")
        with self.db:
            self.db.execute("INSERT INTO block_only_profiles VALUES (1)")
        bot.congratulate(self.db,datetime(2026,12,12))
        caption = telegram.call_args.kwargs["caption"]
        self.assertNotIn('tg://user?id=1"',caption)
        self.assertIn('tg://user?id=2"',caption)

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
            self.db.execute("INSERT INTO birthday_candidates VALUES(1,'12.12','sheet',1)")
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
    @patch.object(bot,"FLOOD_CHAT_ID",-123)
    def test_require_linked_source_or_confirmation(self,telegram):
        telegram.return_value=dict(id=-123,type="supergroup",is_forum=True)
        now=datetime(2026,12,12)
        with self.db:
            self.db.executemany("INSERT INTO birthdays(id,day_month) VALUES(?,'12.12')",[(1,),(2,)])
            self.db.execute("INSERT INTO birthday_candidates VALUES(2,'13.12','telegram',1)")
        bot.congratulate(self.db,now)
        telegram.assert_not_called()
        self.assertIsNone(self.api(1,"state")["birthdaySource"])
        self.assertFalse(self.api(1,"state")["sharePhoto"])
        self.assertFalse(self.api(2,"state")["sharePhoto"])
        with self.db:
            self.db.execute("UPDATE birthday_candidates SET day_month='12.12'")
        self.assertEqual(self.api(2,"state")["birthdaySource"],"telegram")
        bot.congratulate(self.db,now)
        caption=telegram.call_args.kwargs["caption"]
        self.assertIn('href="tg://user?id=2"',caption)
        self.assertNotIn('id=1',caption)
        self.assertTrue(caption.endswith("\n/egor_s_dr"))
        self.api(1,"birthday",birthday="12.12")
        self.assertEqual(self.api(1,"state")["birthdaySource"],"profile")
        bot.congratulate(self.db,now)
        self.assertIn('href="tg://user?id=1"',telegram.call_args.kwargs["caption"])
        self.api(2,"birthday",birthday="")
        self.assertIsNone(self.db.execute("SELECT * FROM birthday_candidates").fetchone())

    @patch.object(bot,"call")
    @patch.object(bot,"FLOOD_CHAT_ID",-123)
    def test_imported_avatar_defaults_and_opt_out_during_render(self,telegram):
        telegram.return_value=dict(id=-123,type="supergroup",is_forum=True)
        with self.db:
            for uid,source in [(1,"telegram"),(2,"sheet")]:
                self.db.execute("INSERT INTO birthdays(id,day_month) VALUES(?,'12.12')",(uid,))
                self.db.execute("INSERT INTO birthday_candidates VALUES(?,'12.12',?,1)",(uid,source))
                state=self.api(uid,"state")
                self.assertTrue(state["sharePhoto"])
                self.assertFalse(state["shareRoom"] or state["shareTag"])
        now=datetime(2026,12,12)
        def decline(uid):
            if uid==1:
                self.api(uid,"birthday",birthday="12.12",sharePhoto=False)
        with patch.object(bot,"birthday_avatar",side_effect=decline) as avatar:
            bot.congratulate(self.db,now)
            self.assertEqual([c.args[0] for c in avatar.call_args_list],[1,2])
        self.assertEqual(telegram.call_count,1)
        self.assertFalse(self.api(1,"state")["sharePhoto"])
        with patch.object(bot,"birthday_avatar",return_value=None) as avatar:
            bot.congratulate(self.db,now)
            avatar.assert_called_once_with(2)
        self.assertEqual(telegram.call_args.args[0],"sendPhoto")
        self.assertEqual(telegram.call_args.kwargs["uploads"]["card"],bot.render_balloons(["Егор","Егор"]))

    def test_commands_in_caption_order(self):
        people=[dict(id=i,name=name,username=None,tag=None,share_room=False)
                for i,name in enumerate(["🎉 Егор Иванов","Маша","Егор","Юля","✨","Ш"*54],1)]
        caption=bot.birthday_caption(people)
        commands=caption.split("\n\n")[-1].splitlines()
        self.assertEqual(commands[:5],["/egor_s_dr","/masha_s_dr","/egor_2_s_dr","/yulya_s_dr","/sosed_s_dr"])
        for command in commands:
            self.assertRegex(command,r"^/[a-z0-9_]{1,32}$")

    @patch.object(bot,"call")
    @patch.object(bot,"FLOOD_CHAT_ID",-123)
    def test_long_captions_split_without_duplicates(self,telegram):
        telegram.return_value=dict(id=-123,type="supergroup",is_forum=True)
        with self.db:
            for uid in range(3,10):
                self.db.execute("INSERT INTO people(id,name,wing,num,side) VALUES(?,?,'A',305,'a')",
                                (uid,"Егор "+"🎂&"*29))
                self.db.execute("INSERT INTO birthdays(id,day_month) VALUES(?,'12.12')",(uid,))
                self.db.execute("INSERT INTO birthday_candidates VALUES(?,'12.12','sheet',1)",(uid,))
        for _ in range(9):
            bot.congratulate(self.db,datetime(2026,12,12))
        captions=[c.kwargs["caption"] for c in telegram.call_args_list if c.args[0]=="sendPhoto"]
        self.assertGreater(len(captions),1)
        for uid in range(3,10):
            self.assertEqual(sum(f'tg://user?id={uid}"' in caption for caption in captions),1)
        for caption in captions:
            self.assertLessEqual(len(caption.encode("utf-16-le")),2048)
            self.assertEqual(caption.count("tg://user"),caption.count("_s_dr"))

    @patch.object(bot,"call")
    @patch.object(bot,"FLOOD_CHAT_ID",-123)
    def test_avatar_only_by_choice_and_cancel_during_render(self,telegram):
        telegram.return_value=dict(id=-123,type="supergroup",is_forum=True)
        for uid in (1,2):
            self.api(uid,"birthday",birthday="12.12",sharePhoto=uid==1)
            self.assertEqual(self.api(uid,"state")["sharePhoto"],uid==1)
        now=datetime(2026,12,12)
        def cancel(uid):
            self.api(uid,"birthday",birthday="")
        with patch.object(bot,"birthday_avatar",side_effect=cancel) as avatar:
            bot.congratulate(self.db,now)
            avatar.assert_called_once_with(1)
        self.assertEqual(telegram.call_count,1)
        self.api(1,"birthday",birthday="12.12",sharePhoto=True)
        with patch.object(bot,"birthday_avatar",side_effect=TimeoutError) as avatar:
            bot.congratulate(self.db,now)
            avatar.assert_called_once_with(1)
        self.assertTrue(telegram.call_args.kwargs["uploads"]["card"].startswith(b"\x89PNG"))
        self.assertIn("/egor_2_s_dr",telegram.call_args.kwargs["caption"])

    def test_render_avatars_and_telegram_download(self):
        from PIL import Image
        jpeg=io.BytesIO()
        Image.new("RGB",(640,360),"#1144ee").save(jpeg,"JPEG")
        responses=[io.BytesIO(b'{"result":{"photos":[[{"width":640,"file_id":"x"}]]}}'),
                   io.BytesIO(b'{"result":{"file_path":"photos/file_2.jpg"}}'),jpeg]
        jpeg.seek(0)
        with patch.object(bot,"urlopen",side_effect=responses) as requests:
            data=bot.birthday_card([dict(id=1,name="Егор",share_photo=True),dict(id=2,name="Маша",share_photo=False)])
        self.assertEqual(requests.call_count,3)
        with Image.open(io.BytesIO(data)) as card, Image.open(bot.SKY_PATH) as background:
            self.assertEqual(card.size,background.size)
            self.assertGreater(card.getpixel(bot.BALLOONS[2][1][0])[2],230)
            self.assertEqual(card.getpixel((768,800)),background.getpixel((768,800)))
        with patch.object(bot,"birthday_avatar",return_value=b"not an image"):
            self.assertEqual(bot.birthday_card([dict(id=1,name="Егор",share_photo=True)]),
                             bot.birthday_card([dict(id=1,name="Егор",share_photo=False)]))

    def test_private_chat_photo_when_profile_list_empty(self):
        chat=dict(id=1,type="private",photo=dict(big_file_id="big"))
        with patch.object(bot,"call",side_effect=[dict(photos=[]),chat,dict(file_path="profile_photos/file_1.jpg")]) as api, \
                patch.object(bot,"urlopen",return_value=io.BytesIO(b"avatar")) as fetch:
            self.assertEqual(bot.birthday_avatar(1),b"avatar")
            self.assertEqual(api.call_args.kwargs["file_id"],"big")
            self.assertTrue(fetch.call_args.args[0].endswith("/profile_photos/file_1.jpg"))
        for other in (dict(chat,id=2),dict(chat,type="group"),dict(id=1,type="private")):
            with patch.object(bot,"call",side_effect=[dict(photos=[]),other]):
                self.assertIsNone(bot.birthday_avatar(1))

    def test_balloon_layouts(self):
        for count,(radius,centers) in bot.BALLOONS.items():
            self.assertEqual(count,len(centers))
            for i,(x,y) in enumerate(centers):
                self.assertTrue(radius<x<1536-radius and radius<y<650-radius)
                for a,b in centers[:i]:
                    self.assertGreater((x-a)**2+(y-b)**2,(2*radius)**2)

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
