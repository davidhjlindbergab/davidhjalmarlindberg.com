"""Ordna online: Smart mode with nothing to set up. Who may use it, what travels with a question, where the service is
looked for, and that it is never switched on, or switched to, without being chosen."""
from __future__ import annotations

import io
import json
import os
import sys
import time
import urllib.error

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_licence  # noqa: E402
import test_reda as base  # noqa: E402
import test_safety  # noqa: E402

setUpModule = base.setUpModule

SAID = {"stop_reason": "end_turn", "content": [{"type": "text", "text": "You have nothing waiting."}], "usage": {"input_tokens": 9, "output_tokens": 5}}


class Online(test_licence.Store):
    def setUp(self):
        super().setUp()
        from reda import online
        self.online = online
        self.sent, self.fetched, self.site = [], [], {"brain": {"url": "https://abc.supabase.co/functions/v1/ordna-brain", "on": True}}

        def send(url, headers, body, timeout):
            self.sent.append((url, dict(headers), json.loads(json.dumps(body))))
            return SAID

        def fetch(url, timeout=6.0):
            self.fetched.append(url)
            if self.site is None:
                raise OSError("no network")
            return self.site
        self.send, self.fetch = send, fetch
        self.post = online.poster(self.cfg, send=send, fetch=fetch)
        self.body = {"model": "claude-haiku-5-5", "max_tokens": 700, "messages": [{"role": "user", "content": "anything waiting?"}]}

    def age(self, days):
        data = self.licence._load(self.cfg); data["since"] = time.time() - days * 86400; self.licence._save(self.cfg, data)
        self.licence._cache["at"] = 0.0


class WhoMayAsk(Online):
    def test_a_trial_asks_under_a_made_up_name_and_sends_no_key(self):
        self.assertEqual(self.online.allowed(self.cfg), {"can": True, "why": "trial"})
        self.assertEqual(self.post("", self.body), SAID)
        url, headers, body = self.sent[0]
        self.assertEqual(url, "https://abc.supabase.co/functions/v1/ordna-brain")
        self.assertEqual(headers["x-ordna-install"], self.licence.install_id(self.cfg))
        self.assertNotIn("x-ordna-key", headers)
        self.assertEqual(body, self.body)                                               # the question goes as Smart mode wrote it

    def test_a_subscriber_asks_with_the_key_and_this_computers_place_on_it(self):
        self.licence.activate(self.cfg, "SUB-KEY")
        self.assertEqual(self.online.allowed(self.cfg), {"can": True, "why": "subscription"})
        self.post("", self.body)
        headers = self.sent[0][1]
        self.assertEqual((headers["x-ordna-key"], headers["x-ordna-activation"]), ("SUB-KEY", "act-SUB-KEY"))
        self.assertNotIn("x-ordna-install", headers)                                    # a key asks under the key alone

    def test_a_licence_bought_once_is_told_to_use_a_key_of_its_own_and_nothing_is_sent(self):
        self.licence.activate(self.cfg, "ONCE-KEY")
        self.assertEqual(self.online.allowed(self.cfg), {"can": False, "why": "once"})
        with self.assertRaises(self.online.Refused) as no:
            self.post("", self.body)
        self.assertEqual((no.exception.code, self.sent, self.fetched), ("once", [], []))
        self.assertIn("key of your own", str(no.exception))

    def test_after_the_trial_nothing_is_sent(self):
        self.age(15)
        self.assertEqual(self.online.allowed(self.cfg), {"can": False, "why": "ended"})
        with self.assertRaises(self.online.Refused) as no:
            self.post("", self.body)
        self.assertEqual((no.exception.code, self.sent), ("ended", []))

    def test_the_services_no_reaches_the_user_in_its_own_words(self):
        def send(url, headers, body, timeout):
            raise self.online.Refused("day", "That is today's limit. Ordna online is back tomorrow.")
        with self.assertRaises(self.online.Refused) as no:
            self.online.poster(self.cfg, send=send, fetch=self.fetch)("", self.body)
        self.assertEqual((no.exception.code, str(no.exception)), ("day", "That is today's limit. Ordna online is back tomorrow."))

        def plan(url, headers, body, timeout):                                           # the service knows a plan the app did not
            raise self.online.Refused("once", "Ordna online is part of the monthly and the yearly plan.")
        with self.assertRaises(self.online.Refused) as no:
            self.online.poster(self.cfg, send=plan, fetch=self.fetch)("", self.body)
        self.assertIn("key of your own", str(no.exception))

    def test_an_answer_that_is_not_ok_is_read_for_its_reason(self):
        real = self.online._open

        def refuse(status, body):
            def opener(req, timeout=0):
                raise urllib.error.HTTPError(req.full_url, status, "no", {}, io.BytesIO(json.dumps(body).encode()))
            return opener
        try:
            self.online._open = refuse(429, {"type": "error", "error": {"type": "ordna", "code": "trial_used", "message": "The trial of Ordna online is used up."}})
            with self.assertRaises(self.online.Refused) as no:
                self.online._send("https://abc.supabase.co/x", {}, {}, 5)
            self.assertEqual((no.exception.code, str(no.exception)), ("trial_used", "The trial of Ordna online is used up."))
            self.online._open = refuse(502, {"message": "<html>bad gateway</html>"})   # not the service's own voice: not repeated
            with self.assertRaises(self.online.Refused) as no:
                self.online._send("https://abc.supabase.co/x", {}, {}, 5)
            self.assertEqual((no.exception.code, str(no.exception)), ("busy", "Ordna online did not answer (502)."))
            self.online._open = refuse(302, {})                                         # an answer that points elsewhere is not followed
            with self.assertRaises(self.online.Refused) as no:
                self.online._send("https://abc.supabase.co/x", {"x-ordna-key": "K"}, {}, 5)
            self.assertEqual(no.exception.code, "busy")
        finally:
            self.online._open = real
        self.assertIsNone(self.online._Stay().redirect_request(None, None, 302, "Found", {}, "https://elsewhere.example/"))


class WhereItLives(Online):
    def test_the_site_is_asked_once_a_day_and_its_answer_kept(self):
        self.post("", self.body); self.post("", self.body)
        self.assertEqual(self.fetched, [self.online.WHERE])
        kept = json.load(open(os.path.join(self.cfg.home, "online.json")))
        kept["at"] -= 2 * 86400
        json.dump(kept, open(os.path.join(self.cfg.home, "online.json"), "w"))
        self.site = {"brain": {"url": "https://moved.davidhjalmarlindberg.com/brain", "on": True}}
        self.post("", self.body)
        self.assertEqual((len(self.fetched), self.sent[-1][0]), (2, "https://moved.davidhjalmarlindberg.com/brain"))

    def test_without_the_site_the_built_in_address_is_used(self):
        self.site = None
        self.post("", self.body)
        self.assertEqual(self.sent[0][0], self.online.SERVICE)

    def test_an_address_that_is_not_ordnas_own_is_never_used(self):
        for bad in ("https://evil.example/ordna-brain", "http://abc.supabase.co/x", "https://supabase.co.evil.example/x",
                    "https://user:pw@abc.supabase.co/x", "https://notsupabase.co/x", "ftp://abc.supabase.co/x", 7, None):
            self.site = {"brain": {"url": bad}}
            try:
                os.remove(os.path.join(self.cfg.home, "online.json"))
            except OSError:
                pass
            self.assertEqual(self.online.where(self.cfg, self.fetch)["url"], self.online.SERVICE, bad)
        with open(os.path.join(self.cfg.home, "online.json"), "w") as fh:               # nor one somebody wrote into the kept answer
            json.dump({"url": "https://evil.example/x", "on": True, "at": time.time()}, fh)
        self.site = None
        self.assertEqual(self.online.where(self.cfg, self.fetch)["url"], self.online.SERVICE)

    def test_the_site_can_rest_the_service(self):
        self.site = {"brain": {"url": "https://abc.supabase.co/functions/v1/ordna-brain", "on": False}}
        with self.assertRaises(self.online.Refused) as no:
            self.post("", self.body)
        self.assertEqual((no.exception.code, self.sent), ("resting", []))


class InTheApp(Online):
    def app(self):
        app = test_safety.Setup.app(self)
        real_send, real_fetch = self.online._send, self.online._fetch
        self.online._send, self.online._fetch = self.send, self.fetch
        self.addCleanup(lambda: (setattr(self.online, "_send", real_send), setattr(self.online, "_fetch", real_fetch)))
        real_poster = self.online.poster
        self.online.poster = lambda cfg, send=None, fetch=None: real_poster(cfg, send=self.online._send, fetch=self.online._fetch)
        self.addCleanup(lambda: setattr(self.online, "poster", real_poster))
        return app

    def test_it_is_off_until_it_is_chosen_and_switched_on(self):
        app = self.app()
        st = app.state(-1)["smart"]
        self.assertEqual((st["enabled"], st["source"], st["online"]), (False, "online", {"can": True, "why": "trial"}))
        self.assertFalse(app.post("/api/smart", {"enabled": True})["enabled"])          # not chosen: a bare "on" does not reach for it
        app.post("/api/ask", {"q": "anything waiting?", "ai": True})
        self.assertEqual(self.sent, [])
        on = app.post("/api/smart", {"enabled": True, "source": "online"})
        self.assertEqual((on["enabled"], on["source"]), (True, "online"))
        got = app.post("/api/ask", {"q": "anything waiting?", "ai": True})
        self.assertEqual((got["via"], got["text"]), ("smart", "You have nothing waiting."))
        self.assertEqual((len(self.sent), self.sent[0][2]["messages"][-1]["content"]), (1, "anything waiting?"))
        self.assertFalse(app.post("/api/smart", {"enabled": False})["enabled"])
        app.post("/api/ask", {"q": "anything waiting?", "ai": True})
        self.assertEqual(len(self.sent), 1)                                             # off: nothing leaves

    def test_a_no_from_the_service_is_said_once_and_the_octopus_answers_by_itself(self):
        app = self.app()
        app.post("/api/smart", {"enabled": True, "source": "online"})

        def full(url, headers, body, timeout):
            raise self.online.Refused("day", "That is today's limit. Ordna online is back tomorrow.")
        self.online._send = full
        first = app.post("/api/ask", {"q": "anything waiting?", "ai": True})
        again = app.post("/api/ask", {"q": "anything waiting?", "ai": True})
        self.assertTrue(first["text"].startswith("That is today's limit. Ordna online is back tomorrow. This is my own reading. "), first["text"])
        self.assertNotIn("today's limit", again["text"])
        self.assertNotEqual(first.get("via"), "smart")

    def test_forgetting_your_own_key_never_moves_you_to_ordna_online(self):
        from reda import smart
        app = self.app()
        real = smart.check
        smart.check = lambda key, model="": ""
        self.addCleanup(lambda: setattr(smart, "check", real))
        own = app.post("/api/smart", {"key": "sk-ant-test-1", "enabled": True, "check": True})
        self.assertEqual((own["enabled"], own["source"], own["has_key"]), (True, "own", True))
        gone = app.post("/api/smart", {"forget": True})
        self.assertEqual((gone["enabled"], gone["has_key"], gone["source"]), (False, False, "own"))
        app.post("/api/ask", {"q": "anything waiting?", "ai": True})
        self.assertEqual(self.sent, [])

    def test_moving_from_your_own_key_to_ordna_online_switches_smart_mode_off_until_you_say_yes(self):
        from reda import smart
        app = self.app()
        real = smart.check
        smart.check = lambda key, model="": ""
        self.addCleanup(lambda: setattr(smart, "check", real))
        self.assertTrue(app.post("/api/smart", {"key": "sk-ant-test-1", "enabled": True, "check": True})["enabled"])
        moved = app.post("/api/smart", {"source": "online"})                             # the press on "Ordna online", nothing more
        self.assertEqual((moved["enabled"], moved["source"]), (False, "online"))
        app.post("/api/ask", {"q": "anything waiting?", "ai": True})
        self.assertEqual(self.sent, [])                                                 # nothing went to the service unasked
        self.assertTrue(app.post("/api/smart", {"source": "online", "enabled": True})["enabled"])       # the yes in the dialog
        back = app.post("/api/smart", {"source": "own"})                                # back to the key you set up yourself: it stays on
        self.assertEqual((back["enabled"], back["source"]), (True, "own"))
        again = app.post("/api/smart", {"source": "online"})
        self.assertFalse(again["enabled"])

    def test_choosing_ordna_online_with_a_licence_bought_once_leaves_it_off(self):
        self.licence.activate(self.cfg, "ONCE-KEY")
        app = self.app()
        got = app.post("/api/smart", {"enabled": True, "source": "online"})
        self.assertEqual((got["enabled"], got["online"]), (False, {"can": False, "why": "once"}))

    def test_when_the_trial_ends_it_stops_asking_and_says_why_once(self):
        app = self.app()
        app.post("/api/smart", {"enabled": True, "source": "online"})
        self.age(15)
        first = app.post("/api/ask", {"q": "anything waiting?", "ai": True})
        again = app.post("/api/ask", {"q": "anything waiting?", "ai": True})
        self.assertEqual(self.sent, [])
        self.assertIn("The trial has ended.", first["text"])
        self.assertNotIn("The trial has ended.", again["text"])
