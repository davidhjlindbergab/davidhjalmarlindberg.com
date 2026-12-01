"""1.2: the octopus reads by itself first and asks the AI only what it cannot; the AI suggests where waiting files belong."""
from __future__ import annotations

import json
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_edge as te  # noqa: E402
import test_reda as base  # noqa: E402

setUpModule = base.setUpModule


def reply(text):
    return {"content": [{"type": "text", "text": text}], "stop_reason": "end_turn"}


class Helper(te.th.Case):
    def setUp(self):
        super().setUp()
        from reda import homes
        from reda.server import App
        homes.learn(self.reda, self.reda.adopt(self.nordlys)["id"])
        self.reda.cfg.set("onboarded", True)
        self.reda.cfg.set("edge_welcomed", True)
        self.app = App(self.reda, watch=False)
        self.edge = self.app.edge
        self.dinos = self.reda.create_project("DINOS")
        self.reda.update_project(self.dinos["id"], keywords=["dinosaur", "museum"])
        self.sent = []

    def post(self, answer):
        def go(key, body, timeout=45.0):
            self.sent.append(body)
            return reply(answer)
        return go

    def test_a_group_nothing_could_place_gets_the_ais_reading_as_a_hint_not_a_move(self):
        te.different(os.path.join(self.incoming, "hf_20261006_142539.mp4"), "a clip")
        self.come("hf_20261006_142539.mp4")
        n = self.app.thinker.round(post=self.post('{"project": "DINOS", "confidence": 0.82, "reason": "Higgsfield clips go to DINOS"}'))
        self.assertEqual(n, 1)
        text = self.sent[0]["messages"][0]["content"]
        self.assertIn('"DINOS"', text)
        self.assertIn("dinosaur", text)                                    # the words the project is known by
        self.assertIn("hf_20261006_142539.mp4", text)                      # the name, never what is inside
        self.assertNotIn("a clip", text)
        self.assertTrue(os.path.exists(os.path.join(self.downloads, "hf_20261006_142539.mp4")))     # nothing moved
        card = self.edge.card()
        self.assertEqual(card["sub"], "The AI's reading")
        self.assertIn("The AI reads it as DINOS, higgsfield clips go to DINOS. File it there?", card["text"])
        self.assertEqual(self.edge.answer(card["id"], card["buttons"][0]["do"])["said"], "Moved 1 file to DINOS.")
        self.assertEqual(self.app.thinker.round(post=self.post("{}")), 0)   # nothing left to think about

    def test_a_name_that_is_no_project_or_a_weak_reading_is_ignored_and_asked_once(self):
        te.different(os.path.join(self.incoming, "IMG_0001.jpg"), "a picture")
        self.come("IMG_0001.jpg")
        self.app.thinker.round(post=self.post('{"project": "Mars Base", "confidence": 0.9, "reason": "?"}'))
        self.assertEqual(len(self.sent), 1)
        self.app.thinker.round(post=self.post('{"project": "DINOS", "confidence": 0.9, "reason": "x"}'))
        self.assertEqual(len(self.sent), 1)                                 # each group is shown to the AI once
        hints = json.loads(self.reda.db.one("SELECT hints FROM loose WHERE name='IMG_0001.jpg'")["hints"] or "[]")
        self.assertFalse(any(h.get("ai") for h in hints))

    def test_with_the_ai_off_nothing_is_sent(self):
        from reda import aithink
        self.assertIsNone(aithink.poster(self.app))


class Hybrid(base.Case):
    def test_the_octopus_answers_by_itself_first_and_asks_the_ai_only_when_lost(self):
        import http.client
        from reda import smart
        from reda.server import App
        cfg = self.reda.cfg
        cfg.set("smart", {"enabled": True, "source": "own", "has_key": True})
        asked = []

        class Fake(smart.Smart):
            def answer(self, q, scope=None, history=None):
                asked.append(q)
                return {"text": "the AI says hi", "via": "smart"}
        app = App(self.reda, watch=False)
        app.start()
        try:
            from unittest import mock
            from reda import keys
            with mock.patch.object(smart, "Smart", Fake), mock.patch.object(keys, "get", return_value="sk-ant-test"):
                def ask(q, **more):
                    conn = http.client.HTTPConnection("127.0.0.1", app.port, timeout=10)
                    conn.request("POST", "/api/ask", body=json.dumps(dict({"q": q}, **more)),
                                 headers={"Cookie": "reda_session=" + app.token, "X-Ordna": "1", "Content-Type": "application/json",
                                          "Origin": "http://127.0.0.1:%d" % app.port})
                    return json.loads(conn.getresponse().read())
                got = ask("what did you do today")
                self.assertNotEqual(got.get("via"), "smart")                # its own reading
                self.assertEqual(asked, [])
                got = ask("plz suggest a cozy autumn vibe for my workspace hmm")
                self.assertEqual((got.get("via"), asked), ("smart", ["plz suggest a cozy autumn vibe for my workspace hmm"]))
                got = ask("what did you do today", ai=True)                 # a follow-up to the AI stays with it
                self.assertEqual(got.get("via"), "smart")
        finally:
            app.stop()


if __name__ == "__main__":
    unittest.main()
