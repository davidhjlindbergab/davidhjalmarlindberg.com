"""What Ordna has done, in numbers, and the picture of them saved to the Desktop."""
from __future__ import annotations

import base64
import os
import struct
import sys
import time
import zlib

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_licence  # noqa: E402
import test_reda as base  # noqa: E402
import test_safety  # noqa: E402

setUpModule = base.setUpModule


def png(width=40, height=30):
    """A real, small PNG."""
    def chunk(kind, body):
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body) & 0xFFFFFFFF)
    rows = b"".join(b"\x00" + bytes([18, 15, 32]) * width for _ in range(height))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows + b"\x00" * 900, 0)) + chunk(b"IEND", b"")


def address(raw):
    return "data:image/png;base64," + base64.b64encode(raw).decode()


class Counting(test_safety.Case):
    def setUp(self):
        super().setUp()
        from reda import summary
        self.summary = summary
        self.reda.create_project("Harbor Film", template="film", code="HF")
        self.reda.create_project("Nordlys")

    def test_it_counts_what_was_filed_by_whom_and_what_was_taken_back(self):
        start = time.time() - 5
        self.come(self.doc("Harbor Film budget.pdf", "Budget. Harbor Film."), self.doc("Harbor Film call sheet.pdf", "Call sheet. Harbor Film."))
        self.come(self.copy_as("Nordlys poster.jpg"))
        self.come(self.doc("loose note.pdf", "A note."), self.doc("another note.pdf", "Another."))
        self.come(self.doc("Harbor Film schedule.pdf", "Schedule. Harbor Film."))
        self.assertEqual(self.reda.undo_last()["restored"], 1)                         # one move taken back
        note = next(r for r in self.waiting() if r["name"] == "loose note.pdf")
        nordlys = next(p for p in self.reda.db.projects() if p["name"] == "Nordlys")
        self.reda.assign_loose(nordlys["id"], ids=[note["id"]])                         # one filed on your word
        got = self.summary.count(self.reda, start)
        self.assertEqual((got["filed"], got["alone"], got["asked"], got["back"], got["projects"]), (4, 3, 1, 1, 2))
        self.assertEqual((got["kinds"]["doc"], got["kinds"]["image"]), (3, 1))
        self.assertEqual(got["waiting"], len(self.waiting()))
        self.assertGreater(got["bytes"], 0)
        text = repr(got)
        for name in ("Harbor", "Nordlys", "budget", "poster", "note"):                  # numbers only: nothing is named
            self.assertNotIn(name, text)

    def test_only_what_happened_since_then_is_counted(self):
        self.come(self.doc("Harbor Film budget.pdf", "Budget. Harbor Film."))
        self.reda.db.run("UPDATE moves SET ts=ts-40*86400")
        self.come(self.doc("Harbor Film call sheet.pdf", "Call sheet. Harbor Film."))
        self.assertEqual(self.summary.count(self.reda, time.time() - 86400)["filed"], 1)
        self.assertEqual(self.summary.count(self.reda, 0.0)["filed"], 2)

    def test_a_new_installation_has_nothing_to_show(self):
        got = self.summary.count(self.reda, time.time())
        self.assertEqual((got["filed"], got["back"], got["projects"], got["waiting"]), (0, 0, 0, 0))


class ThePicture(test_safety.Case):
    def setUp(self):
        super().setUp()
        from reda import summary
        self.summary = summary
        self.desk = os.path.join(self.home, "Desktop")

    def test_it_is_saved_to_the_desktop_and_never_over_another_file(self):
        raw = png()
        first = self.summary.save_picture(self.reda, address(raw))
        second = self.summary.save_picture(self.reda, address(raw))
        self.assertEqual([os.path.basename(first), os.path.basename(second)], ["My files, filed by Ordna.png", "My files, filed by Ordna 2.png"])
        self.assertEqual((os.path.dirname(first), open(first, "rb").read()), (self.desk, raw))

    def test_only_a_picture_is_taken(self):
        for bad in ("", "data:text/html;base64," + base64.b64encode(b"<script>").decode(), "data:image/png;base64,!!!not base64!!!",
                    address(b"GIF89a" + b"\x00" * 2000), address(png()[:200]), "data:image/png;base64," + "A" * 9_000_000):
            with self.assertRaises(ValueError):
                self.summary.save_picture(self.reda, bad)
        self.assertEqual(os.listdir(self.desk), [])

    def test_ordna_leaves_its_own_picture_where_it_is(self):
        from reda.watcher import Watcher
        self.reda.create_project("Harbor Film", template="film", code="HF")
        self.reda.cfg.data["watch"] = [{"path": self.desk, "delay_minutes": 0}]
        w = Watcher(self.reda)
        w.baseline()
        saved = self.summary.save_picture(self.reda, address(png()), folder=self.desk)
        test_safety.fixtures.pdf(os.path.join(self.desk, "Harbor Film budget.pdf"), "Budget. Harbor Film.")
        for _ in range(6):
            w.tick()
            time.sleep(0.05)
        self.assertTrue(os.path.exists(saved))                                          # the picture stays on the Desktop
        self.assertFalse(self.reda.db.one("SELECT 1 AS x FROM loose WHERE path=?", (saved,)))


class InTheApp(test_licence.Store):
    def test_the_window_gets_the_numbers_for_the_time_it_has_had_ordna(self):
        self.reda.create_project("Harbor Film", template="film", code="HF")
        self.licence.state(self.cfg, fresh=True)
        self.come(self.doc("Harbor Film budget.pdf", "Budget. Harbor Film."))
        data = self.licence._load(self.cfg); data["since"] = time.time() - 13.5 * 86400; self.licence._save(self.cfg, data)
        self.reda.db.run("UPDATE moves SET ts=?", (time.time() - 3 * 86400,))
        self.licence._cache["at"] = 0.0
        app = test_safety.Setup.app(self)
        got = app.post("/api/summary", {})
        self.assertEqual((got["filed"], got["days"], got["trial_days"], got["mode"]), (1, 14, 14, "trial"))
        from reda import desk
        shown, real = [], desk.reveal
        desk.reveal = shown.append
        self.addCleanup(lambda: setattr(desk, "reveal", real))
        saved = app.post("/api/summary/picture", {"png": address(png())})
        self.assertTrue(saved["ok"] and saved["path"].endswith("My files, filed by Ordna.png"))
        self.assertEqual(len(shown), 1)
        with self.assertRaises(ValueError):
            app.post("/api/summary/picture", {"png": "data:image/png;base64,AAAA"})
