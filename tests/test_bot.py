import importlib
import io
import os
import tempfile
import unittest
from contextlib import closing
from unittest.mock import call, patch
from urllib.error import HTTPError, URLError


TEST_URL = "https://example.test/mini-app"


class StopPolling(Exception):
    pass


def private_update(update_id, text, chat_id=7):
    return {"update_id": update_id, "message": {"chat": {"type": "private", "id": chat_id}, "text": text}}


class BotTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with patch.dict(os.environ, {"BOT_TOKEN": "fixture-token", "APP_URL": TEST_URL}):
            cls.bot = importlib.import_module("bot")
        cls.token = patch.multiple(cls.bot, TOKEN="fixture-token", URL=TEST_URL)
        cls.token.start()
        cls.addClassCleanup(cls.token.stop)

    def run_until_stopped(self):
        with tempfile.TemporaryDirectory() as root, patch.object(self.bot.server,"DB",root+"/bot.sqlite"):
            self.bot.server.setup()
            with self.assertRaises(StopPolling):
                self.bot.run()

    def test_menu_commands_and_start_button_point_at_the_mini_app(self):
        updates = [
            private_update(10, "Хочу открыть приложение"),
            {"update_id": 11, "message": {"chat": {"type": "group", "id": 20}, "text": "/start"}},
            private_update(12, "/start@disk_new_bot payload"),
        ]
        with patch.object(self.bot, "call", side_effect=[True, True, updates, True, StopPolling]) as telegram:
            self.run_until_stopped()
        menu, commands, first_poll, reply, next_poll = telegram.call_args_list
        self.assertEqual(menu.args, ("setChatMenuButton",))
        self.assertEqual(menu.kwargs["menu_button"]["web_app"]["url"], TEST_URL)
        self.assertEqual(commands.args, ("setMyCommands",))
        self.assertEqual(commands.kwargs["commands"][0]["command"], "start")
        self.assertEqual(first_poll.kwargs["offset"], 0)
        self.assertEqual(reply.args, ("sendMessage",))
        self.assertEqual(reply.kwargs["chat_id"], 7)
        self.assertEqual(reply.kwargs["reply_markup"]["inline_keyboard"][0][0]["web_app"]["url"], TEST_URL)
        self.assertEqual(reply.kwargs["reply_markup"]["inline_keyboard"][1][0]["web_app"]["url"], TEST_URL+"?open=agreements")
        self.assertEqual(next_poll.kwargs["offset"], 13)

    def test_birthday_opens_settings(self):
        updates = [private_update(14,"/birthday")]
        with patch.object(self.bot,"call",side_effect=[True,True,updates,True,StopPolling]) as telegram:
            self.run_until_stopped()
        reply = telegram.call_args_list[3]
        button = reply.kwargs["reply_markup"]["inline_keyboard"][0][0]
        self.assertEqual(button["web_app"]["url"],TEST_URL+"?open=birthday")

    def test_announcement_opens_agreements_and_counts_one_person_per_day(self):
        updates = [private_update(i,"/start agreements") for i in (27,28)]
        with patch.object(self.bot,"call",side_effect=[True,True,updates,True,True,StopPolling]) as telegram, \
                tempfile.TemporaryDirectory() as root, \
                patch.multiple(self.bot.server,DB=root+"/visits.sqlite",TOKEN="test-visit",DEMO=False):
            self.bot.server.setup()
            with self.assertRaises(StopPolling):
                self.bot.run()
            with closing(self.bot.server.connect()) as db:
                self.assertEqual(db.execute("SELECT COUNT(*) FROM daily_visits WHERE kind='start'").fetchone()[0],1)
            for reply in telegram.call_args_list[3:5]:
                first = reply.kwargs["reply_markup"]["inline_keyboard"][0][0]
                self.assertEqual(first["text"],"Договорённости")
                self.assertEqual(first["web_app"]["url"],TEST_URL+"?open=agreements")

    def test_blocked_chat_advances_offset_and_does_not_stop_later_updates(self):
        updates = [private_update(25, "/start", chat_id=1), private_update(26, "/start", chat_id=2)]
        blocked = HTTPError(TEST_URL, 403, "Forbidden", {}, None)
        with patch.object(self.bot, "call", side_effect=[True, True, updates, blocked, True, StopPolling]) as telegram:
            self.run_until_stopped()
        self.assertEqual(telegram.call_args_list[-2].kwargs["chat_id"], 2)
        self.assertEqual(telegram.call_args_list[-1].kwargs["offset"], 27)

    def test_polling_honors_retry_after_and_recovers(self):
        throttled = HTTPError(
            TEST_URL, 429, "Too Many Requests", {}, io.BytesIO(b'{"parameters":{"retry_after":3}}'),
        )
        with (
            patch.object(self.bot, "call", side_effect=[True, True, throttled, URLError("temporary"), [], StopPolling]) as telegram,
            patch.object(self.bot.time, "sleep") as sleep,
        ):
            self.run_until_stopped()
        self.assertEqual(sleep.call_args_list, [call(3), call(6)])
        self.assertEqual([entry.args[0] for entry in telegram.call_args_list].count("setChatMenuButton"), 1)
        self.assertEqual(telegram.call_args_list[-1].kwargs["offset"], 0)

    def test_bad_reply_does_not_block_the_queue_or_stop_polling(self):
        updates = [private_update(31, "/start"), private_update(32, "/start", chat_id=9)]
        malformed = HTTPError(TEST_URL, 429, "Too Many Requests", {}, io.BytesIO(b"truncated"))
        rejected = HTTPError(TEST_URL, 400, "Bad request", {}, None)
        with (
            patch.object(self.bot, "call", side_effect=[
                True, True, malformed, ValueError("invalid result"), updates, rejected, True, StopPolling,
            ]) as telegram,
            patch.object(self.bot.time, "sleep") as sleep,
        ):
            self.run_until_stopped()
        self.assertEqual(sleep.call_args_list, [call(1), call(2)])
        self.assertEqual(telegram.call_args_list[-2].kwargs["chat_id"], 9)
        self.assertEqual(telegram.call_args_list[-1].kwargs["offset"], 33)

    def test_invalid_telegram_response_is_retryable(self):
        for body in (b'{"result":null}', b'{"ok":false}', b'{"result":"unexpected"}', b'{'):
            with self.subTest(body=body), patch.object(self.bot, "urlopen", return_value=io.BytesIO(body)):
                with self.assertRaises(ValueError):
                    self.bot.call("getUpdates")

    def test_market_album_only_in_designated_topic(self):
        user=dict(id=42,first_name="Имя",username="test_user")
        fields=dict(title="A & B",description="<b>Текст</b>",when="Вечером")
        with patch.object(self.bot,"call") as telegram, patch.object(self.bot.server,"MARKET_APPROVED",False):
            with self.assertRaises(ValueError):
                self.bot.send_listing(user,"Продам","700 ₽","B",fields,[])
            telegram.assert_not_called()
            with patch.multiple(self.bot.server,MARKET_APPROVED=True,DEMO=False):
                for count,method in [(0,"sendMessage"),(1,"sendPhoto"),(10,"sendMediaGroup")]:
                    self.bot.send_listing(user,"Продам","700 ₽","B",fields,[b"test"]*count)
                    sent=telegram.call_args
                    self.assertEqual(sent.args,(method,))
                    self.assertEqual((sent.kwargs["chat_id"],sent.kwargs["message_thread_id"]),(-1004313254279,11146))
                media=sent.kwargs["media"]
                self.assertEqual(len(media),10)
                self.assertTrue(all("caption" not in p for p in media[1:]))
                self.assertIn("A &amp; B",media[0]["caption"])
                self.assertIn("&lt;b&gt;",media[0]["caption"])
                self.assertIn("https://t.me/test_user",media[0]["caption"])
