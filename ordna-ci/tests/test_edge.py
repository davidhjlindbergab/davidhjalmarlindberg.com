"""1.1: nobody chooses a project, the card at the edge of the screen, what a group of waiting files says about
itself (where it lies, the whole name it shares), and clips that open on black."""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fixtures  # noqa: E402
import test_homes as th  # noqa: E402
import test_reda as base  # noqa: E402

setUpModule = base.setUpModule


def different(path, text):
    """A small file unlike any other (the same bytes twice would be filed as a duplicate)."""
    return th.touch(path, ("%s\n" % text).encode("utf-8") * 40)


class Card(th.Case):
    def setUp(self):
        super().setUp()
        from reda import homes
        from reda.server import App
        self.project = self.reda.adopt(self.nordlys)
        homes.learn(self.reda, self.project["id"])
        self.reda.cfg.set("onboarded", True)
        self.reda.cfg.set("edge_welcomed", True)          # the welcome has its own test
        self.app = App(self.reda, watch=False)
        self.edge = self.app.edge

    def land(self, *names):
        for n in names:
            if n.endswith(".docx"):
                fixtures.docx(os.path.join(self.incoming, n), "Notes about %s." % n)
            else:
                different(os.path.join(self.incoming, n), n)
        return self.come(*names)

    def test_a_new_kind_of_file_is_asked_about_and_one_press_makes_the_folder_and_files_it(self):
        self.assertIsNone(self.edge.card())                               # nothing to say: no card
        self.land("Nordlys Film subtitles.srt")
        card = self.edge.card()
        self.assertEqual(card["kind"], "ask")
        self.assertEqual(card["text"], "Nordlys Film has no folder for subtitle files yet. Make one called “04_Subtitles”?")
        self.assertEqual([b["label"] for b in card["buttons"]][0], "Make “04_Subtitles”")       # named the way its other folders are
        self.assertEqual(card["buttons"][-1], {"label": "Not now", "do": "later", "quiet": True})
        said = self.edge.answer(card["id"], card["buttons"][0]["do"])
        self.assertEqual(said, {"said": "Moved 1 file to Nordlys Film.", "mood": "happy"})
        self.assertTrue(os.path.isfile(os.path.join(self.nordlys, "04_Subtitles", "Nordlys Film subtitles.srt")))
        self.assertIsNone(self.edge.card())                               # your own answer is not news
        self.assertTrue(self.reda.undo_redo_state()["undo"])              # and it can be undone like any other move

    def test_an_answer_moves_the_files_the_card_was_about_and_no_others(self):
        self.land("Nordlys Film subtitles.srt")
        card = self.edge.card()
        self.assertIn("subtitle files", card["text"])
        self.land("Nordlys Film captions two.srt", "Nordlys Film captions three.srt")      # they join the same group after the card was drawn
        said = self.edge.answer(card["id"], card["buttons"][0]["do"])
        self.assertEqual(said["said"], "Moved 1 file to Nordlys Film.")
        self.assertEqual(sorted(os.listdir(os.path.join(self.nordlys, "04_Subtitles"))), ["Nordlys Film subtitles.srt"])
        self.assertTrue(os.path.exists(os.path.join(self.downloads, "Nordlys Film captions two.srt")))
        again = self.edge.card()                                          # the two that came later get a question of their own
        self.assertNotEqual(again["id"], card["id"])
        self.assertEqual(self.edge.answer(again["id"], "later"), {})

    def test_two_kinds_of_file_are_asked_about_one_folder_at_a_time(self):
        self.land("Nordlys Film subtitles.srt", "Nordlys Film fonts pack.zip")
        for _ in range(2):
            card = self.edge.card()
            self.assertIn("has no folder for", card["text"])
            self.assertEqual(self.edge.answer(card["id"], card["buttons"][0]["do"])["said"], "Moved 1 file to Nordlys Film.")
        filed = [t for t in self.tree(self.nordlys) if t.endswith((".srt", ".zip"))]
        self.assertEqual(len(filed), 2)
        self.assertEqual(len({os.path.dirname(t) for t in filed}), 2)     # each in the folder made for its kind
        self.assertIsNone(self.edge.card())

    def test_a_folder_the_card_cannot_make_sends_you_to_the_window_and_moves_nothing(self):
        self.land("Nordlys Film subtitles.srt")
        card = self.edge.card()
        self.edge.about[card["id"]]["kind"] = "file"                      # a group of several kinds has no one kind to make a folder for
        self.assertEqual(self.edge.answer(card["id"], card["buttons"][0]["do"]), {"open": True})
        self.assertEqual(self.app.goto["tab"], "now")
        self.assertTrue(os.path.exists(os.path.join(self.downloads, "Nordlys Film subtitles.srt")))
        self.assertIsNone(self.edge.card())                               # not asked again on the card; it waits in the window

    def test_the_first_card_is_a_welcome_and_then_it_is_calm_for_a_while(self):
        from reda import edge
        self.reda.cfg.set("edge_welcomed", False)
        self.land("Nordlys Film subtitles.srt")
        card = self.edge.card()
        self.assertEqual((card["id"], card["kind"], card["title"]), ("welcome", "welcome", "Hi, I’m Ordna."))
        self.assertEqual(self.edge.answer("welcome", "welcomed"), {})
        self.assertIsNone(self.edge.card())                               # settling in: no questions yet
        self.assertGreater(self.reda.cfg.get("edge_calm_until"), time.time() + edge.CALM - 5)
        self.reda.cfg.set("edge_calm_until", 0)
        self.assertIn("subtitle files", self.edge.card()["text"])          # then the question comes
        self.assertNotEqual(self.edge.card()["id"], "welcome")             # and the welcome never again

    def test_quiet_stops_cards_and_notifications_and_filing_goes_on(self):
        from reda import edge
        self.land("Nordlys Film subtitles.srt")
        card = self.edge.card()
        said = self.edge.answer(card["id"], "quiet:3600")
        self.assertTrue(said["said"].startswith("Quiet until ") and "keeps filing" in said["said"])
        self.assertIsNone(self.edge.card())
        self.assertTrue(self.edge.quiet())
        self.land("Nordlys Film budget notes.docx")
        self.assertEqual(len(self.files(status="filed")), 1)                # filing goes on
        self.assertIsNone(self.edge.card())                                 # and is not told
        self.edge.set_quiet("forever")
        self.assertEqual(self.reda.cfg.get("quiet_until"), edge.FOREVER)
        self.assertIsNone(self.edge.card())
        self.edge.set_quiet("wake")
        card = self.edge.card()
        self.assertEqual(card["kind"], "ask")                                # awake: the waiting question, not the news from while asleep

    def test_another_drops_the_projects_in_the_card_and_one_press_files(self):
        for n in ("DINOS", "Tuvstar"):
            self.reda.create_project(n)
        different(os.path.join(self.incoming, "IMG_9931.jpg"), "a picture")
        self.come("IMG_9931.jpg")
        card = self.edge.card()
        self.assertIn({"label": "Choose a project", "do": "list", "main": True}, card["buttons"])
        self.assertEqual([p["name"] for p in card["projects"]], ["DINOS", "Nordlys Film", "Tuvstar"])
        dinos = next(p for p in card["projects"] if p["name"] == "DINOS")
        self.assertEqual(self.edge.answer(card["id"], "project:%d" % dinos["id"])["said"], "Moved 1 file to DINOS.")

    def test_news_comes_at_most_every_few_minutes_and_is_told_together(self):
        self.land("Nordlys Film budget notes.docx")
        first = self.edge.card()
        self.assertEqual(first["text"], "A new file went to Nordlys Film.")
        self.edge.answer(first["id"], "seen")
        self.land("Nordlys Film schedule notes.docx", "Nordlys Film call sheet.docx")
        self.assertIsNone(self.edge.card())                                 # too soon after the last
        self.edge.news_at -= 11 * 60
        self.edge.sig = None
        self.assertEqual(self.edge.card()["text"], "2 new files went to Nordlys Film.")

    def test_not_now_is_not_asked_again_and_the_file_stays(self):
        self.land("Nordlys Film subtitles.srt")
        card = self.edge.card()
        self.assertEqual(self.edge.answer(card["id"], "later"), {})
        self.assertIsNone(self.edge.card())
        self.assertTrue(os.path.exists(os.path.join(self.downloads, "Nordlys Film subtitles.srt")))
        self.assertEqual(len(self.app.waiting()), 1)                      # it still waits in the window

    def test_what_ordna_files_by_itself_is_news_with_undo(self):
        self.land("Nordlys Film budget notes.docx")
        card = self.edge.card()
        self.assertEqual((card["kind"], card["text"], card["chip"], card["ttl"] > 0),
                         ("news", "A new file went to Nordlys Film.", "Docs", True))
        self.assertEqual(self.edge.answer(card["id"], "undo"), {"said": "Put back 1 file."})
        self.assertTrue(os.path.exists(os.path.join(self.downloads, "Nordlys Film budget notes.docx")))
        self.assertIsNone(self.edge.card() if not self.app.waiting() else None)

    def test_news_can_be_switched_off_and_nothing_from_before_is_said(self):
        self.reda.cfg.set("edge_news", False)
        self.land("Nordlys Film budget notes.docx")
        self.assertIsNone(self.edge.card())
        self.reda.cfg.set("edge_news", True)
        self.assertIsNone(self.edge.card())                               # switched on again: old news stays unsaid
        self.reda.cfg.set("edge", False)
        self.land("Nordlys Film subtitles.srt")
        self.assertIsNone(self.edge.card())                               # the card is off: nothing at all
        self.assertFalse(self.edge.showing())

    def test_files_that_share_a_whole_name_are_asked_about_as_one_new_project(self):
        names = ["THERE'S SOMETHING I NEED TO TELL YOU ep%d mix.wav" % i for i in range(1, 5)] + ["THERE'S SOMETHING I NEED TO TELL YOU_30 PROMO.txt"]
        self.land(*names)
        card = self.edge.card()
        self.assertEqual(card["text"], "5 new files are named “There's Something I Need To Tell You”. Is that a new project?")
        self.assertEqual(card["buttons"][0], {"label": "Create it", "do": "create", "main": True})
        said = self.edge.answer(card["id"], "create")
        self.assertEqual(said["said"], "Moved 5 files to There's Something I Need To Tell You.")
        made = next(p for p in self.reda.db.projects() if p["name"] == "There's Something I Need To Tell You")
        self.assertEqual(len(self.files(project_id=made["id"])), 5)

    def test_its_round_through_the_folders_says_what_is_worth_a_look_once(self):
        from unittest import mock
        from reda import edge, insights
        with mock.patch.object(insights, "duplicates", return_value={"count": 14, "extra": 2100 * 1000 * 1000}), \
                mock.patch.object(insights, "forgotten", return_value={"count": 2, "size": 900 * 1000 * 1000}):
            self.assertIsNone(self.edge.card())                           # no round has been made yet, and none is due this soon
            self.edge.round()
        card = self.edge.card()
        self.assertEqual(card["text"], "Ordna went through your folders: 14 files are kept more than once, 2.1 GB in extra copies. Look through them?")
        self.assertEqual(self.edge.answer(card["id"], "tidy"), {"open": True})
        self.assertEqual(self.app.goto["tab"], "tidy")
        with mock.patch.object(insights, "duplicates", return_value={"count": 15, "extra": 2200 * 1000 * 1000}), \
                mock.patch.object(insights, "forgotten", return_value={"count": 0, "size": 0}):
            self.edge.round()
        self.assertIsNone(self.edge.card())                               # said once: not again the same day, and not for a little more
        self.assertEqual(edge.ONCE_A, 24 * 3600)

    def test_the_app_around_ordna_is_quiet_while_the_card_is_there(self):
        import json
        import http.client
        self.reda.cfg.set("notifications", True)
        self.app.start()
        try:
            def state(q):
                conn = http.client.HTTPConnection("127.0.0.1", self.app.port, timeout=10)
                conn.request("GET", "/api/state?since=0" + q, headers={"Cookie": "reda_session=" + self.app.token})
                return json.loads(conn.getresponse().read())
            self.assertTrue(state("&app=1")["settings"]["notifications"])           # no card window: the app says it
            self.edge.card()                                                          # the card's window asks
            self.assertFalse(state("&app=1")["settings"]["notifications"])
            self.assertTrue(state("")["settings"]["notifications"])                 # the window still shows the setting as it is
            conn = http.client.HTTPConnection("127.0.0.1", self.app.port, timeout=10)
            conn.request("GET", "/edge?t=" + self.app.token)
            got = conn.getresponse()
            self.assertEqual((got.status, got.getheader("Location")), (303, "/edge"))
        finally:
            self.app.stop()


class NobodyChooses(th.Case):
    def test_a_project_chosen_before_1_1_becomes_a_hint_that_fades(self):
        from reda.engine import FOCUS_DAYS, Reda
        p = self.reda.create_project("Harbor Film")
        cfg = self.reda.cfg
        cfg.set("focus_only", False)
        cfg.set("context_filing", "always")
        cfg.set("active_project", p["id"])
        cfg.set("active_followed", False)
        again = Reda(cfg)
        self.assertEqual((cfg.get("context_filing"), cfg.get("active_followed"), cfg.get("focus_only")), ("similar", True, True))
        self.assertEqual(again.active_project()["id"], p["id"])                        # still what you seem to be working on
        cfg.set("active_since", time.time() - (FOCUS_DAYS + 1) * 86400)
        self.assertIsNone(again.active_project())                                      # nothing pointed at it for days: it no longer counts
        again.set_active(p["id"], why="you put new files there")                       # seen again
        self.assertEqual(again.active_project()["id"], p["id"])
        again.set_active(None)
        again.set_active(p["id"])                                                      # set without a reason, as an older door might
        cfg.set("active_since", time.time() - (FOCUS_DAYS + 1) * 86400)
        self.assertIsNone(again.active_project())                                      # it fades all the same

    def test_a_new_project_is_made_without_becoming_where_files_go(self):
        from reda.server import App
        app = App(self.reda, watch=False)
        app.start()
        try:
            import http.client
            import json
            conn = http.client.HTTPConnection("127.0.0.1", app.port, timeout=10)
            conn.request("POST", "/api/onboard", body=json.dumps({"project": "First One"}),
                         headers={"Cookie": "reda_session=" + app.token, "X-Ordna": "1", "Content-Type": "application/json",
                                  "Origin": "http://127.0.0.1:%d" % app.port})
            self.assertEqual(conn.getresponse().status, 200)
            self.assertIsNone(self.reda.cfg.get("active_project"))
            self.assertEqual([p["name"] for p in self.reda.db.projects()], ["First One"])
            from reda import setup
            setup.apply(app, {"project": "Second One"})                                # the setup's own way of making the first project
            self.assertIsNone(self.reda.cfg.get("active_project"))
            self.reda.set_active(self.reda.db.projects()[0]["id"])
            self.assertTrue(app.state(0)["followed"])                                  # whatever Ordna takes you to be on is shown, so it can be waved away
        finally:
            app.stop()


class Piles(th.Case):
    def test_a_group_says_where_its_files_lie_and_the_whole_name_they_share(self):
        from reda import pile
        desk = os.path.join(self.root, "Desktop")
        os.makedirs(desk, exist_ok=True)
        self.assertEqual(pile.shared_name("something", ["THERE'S SOMETHING I NEED TO TELL YOU_30 PROMO_BBC 2 (1)_7.mp4",
                                                        "THERE'S SOMETHING I NEED TO TELL YOU ep1 mix.wav", "there's something i need to tell you - music.wav"]),
                         "There's Something I Need To Tell You")
        self.assertEqual(pile.shared_name("nordlys", ["Nordlys Film budget v2.xlsx", "Nordlys Film final export.mp4", "nordlys film poster.png"]), "Nordlys Film")
        self.assertEqual(pile.shared_name("abisko", ["Abisko day 1.mov", "abisko interview.wav", "Abisko_timelapse_04.mp4"]), "")     # one word is all they share
        rows = [{"path": os.path.join(self.downloads, "a.mov")}, {"path": os.path.join(self.downloads, "b.mov")}, {"path": os.path.join(desk, "c.mov")}]
        got = pile.places(rows)
        self.assertEqual([(os.path.basename(g["path"]), g["count"]) for g in got], [("Downloads", 2), ("Desktop", 1)])


@unittest.skipUnless(shutil.which("ffmpeg"), "needs ffmpeg")
class BlackOpenings(unittest.TestCase):
    def test_a_clip_that_opens_on_black_is_shown_by_a_frame_further_in(self):
        from reda import fingerprint
        tmp = base.BASE if hasattr(base, "BASE") else "/tmp"
        clip, out = os.path.join(tmp, "fade-in.mp4"), os.path.join(tmp, "fade-in.jpg")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "color=black:s=320x180:d=3", "-f", "lavfi", "-i", "testsrc=s=320x180:d=3",
                        "-filter_complex", "[0:v][1:v]concat=n=2:v=1[v]", "-map", "[v]", "-pix_fmt", "yuv420p", "-r", "12", clip], check=True)
        tool = fingerprint.ffmpeg_path()
        self.assertTrue(fingerprint.thumbnail(clip, "video", out, 160))
        self.assertFalse(fingerprint._dark(tool, out))
        self.assertFalse(os.path.exists(out + ".later.jpg"))


if __name__ == "__main__":
    unittest.main()
