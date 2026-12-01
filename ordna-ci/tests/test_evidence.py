"""The default rule: a file is moved only when something shows where it belongs.
What Ordna cannot place stays where it is, is asked about once per group, and is
looked at again whenever Ordna learns something."""
from __future__ import annotations

import os
import shutil
import sys
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fixtures  # noqa: E402
import test_reda as base  # noqa: E402

setUpModule = base.setUpModule


class Case(base.Case):
    def setUp(self):
        super().setUp()
        self.reda.cfg.data["context_filing"] = "similar"      # the defaults
        self.reda.cfg.data["undecided"] = "leave"
        self.w = self.watcher()

    def come(self, *names):
        for n in names:
            self.arrive(os.path.basename(n))
        return self.pump(self.w)

    def copy_as(self, name, src=None, salt=None):
        src = os.path.join(self.incoming, os.path.basename(src or base.MADE["reference"]))
        with open(src, "rb") as a, open(os.path.join(self.incoming, name), "wb") as b:
            b.write(a.read() + (salt or name).encode())
        return name

    def waiting(self):
        return self.reda.db.all("SELECT * FROM loose WHERE status='waiting' ORDER BY id")

    def in_downloads(self):
        return sorted(os.listdir(self.downloads))


class OnlyWhenUnderstood(Case):
    def test_a_file_that_says_nothing_about_a_project_is_not_put_in_one(self):
        blick = self.reda.create_project("Blick")
        self.reda.set_active(blick["id"])                      # you are "on" Blick
        fixtures.code_zip(os.path.join(self.incoming, "Ordna-0.4.0.zip"))
        done = self.come("Ordna-0.4.0.zip")
        self.assertEqual([(d.action, d.reason, d.waiting) for d in done],
                         [("leave", "Not for a project", True)])
        self.assertEqual(self.in_downloads(), ["Ordna-0.4.0.zip"])
        self.assertEqual(self.files(), [])
        row = self.waiting()[0]
        self.assertEqual((row["shown"], "in a folder called Ordna" in row["about"]), (1, True))     # a name no project has: Ordna asks if it is new work
        # a clip from nowhere in particular: not filed either, but worth asking about
        shutil.copy2(base.MADE["clips"][5], os.path.join(self.incoming, "test.mov"))
        done = self.come("test.mov")
        self.assertEqual((done[0].action, [h["name"] for h in done[0].hints]), ("leave", ["Blick"]))
        # files that carry the project's name go there, whatever kind they are
        fixtures.code_zip(os.path.join(self.incoming, "Blick-3.10.0-mac.zip"), top="Blick")
        with open(os.path.join(self.incoming, "Blick 3.10 Installer.dmg"), "wb") as fh:
            fh.write(b"x" * 4096)
        done = self.come("Blick-3.10.0-mac.zip", "Blick 3.10 Installer.dmg")
        self.assertEqual(sorted((d.project_name, d.reason) for d in done),
                         [("Blick", "its name mentions Blick")] * 2)
        self.assertEqual(self.in_downloads(), ["Ordna-0.4.0.zip", "test.mov"])

    def test_one_answer_files_the_whole_group_and_teaches(self):
        harbor = self.reda.create_project("Harbor Film", code="HARBOR", template="film")
        self.reda.set_active(harbor["id"])
        done = self.come(base.MADE["clips"][3], base.MADE["clips"][4], base.MADE["clips"][5])      # nothing says what they are for
        self.assertEqual([d.action for d in done], ["leave"] * 3)
        self.assertEqual(len(self.in_downloads()), 3)
        rows = self.waiting()
        self.assertEqual(len({r["cluster"] for r in rows}), 1)                       # they came together
        moved = self.reda.assign_loose(harbor["id"], cluster=rows[0]["cluster"])     # one tap
        self.assertEqual([d.action for d in moved], ["file"] * 3)
        self.assertEqual((self.in_downloads(), self.waiting()), ([], []))
        # taking your answer back puts them in line for a new one, and nothing moves by itself meanwhile
        self.reda.undo_batch(self.reda.db.one("SELECT id FROM batches ORDER BY ts DESC")["id"])
        back = self.waiting()
        self.assertEqual((len(self.in_downloads()), [(r["shown"], r["found"], r["reason"]) for r in back]),
                         (3, [(1, 1, "You put it back")] * 3))
        self.assertEqual(self.reda.reconsider(), [])
        moved = self.reda.assign_loose(harbor["id"], cluster=back[0]["cluster"])
        self.assertEqual(([d.action for d in moved], self.in_downloads()), (["file"] * 3, []))
        # the next clip from the same run follows them
        done = self.come(base.MADE["clips"][0])
        self.assertEqual((done[0].project_name, done[0].reason.split(" as ")[0], done[0].guess),
                         ("Harbor Film", "it came in the same run", False))
        # and from now on Ordna knows what you make with that tool while you are on this project
        still = os.path.join(self.root, "another.png")
        later = os.path.join(self.incoming, "hf_20261120_150000_b0000009-0000-4000-8000-000000000001.mp4")
        fixtures.still(still, "yuvtestsrc=s=640x360")
        fixtures.clip(later, still, 0)
        fixtures.origin(later, ["https://higgsfield.ai/"])
        done = self.come(later)                                # hours later, a frame it has never seen
        self.assertEqual((done[0].project_name, done[0].reason, done[0].guess),
                         ("Harbor Film", "you seem to be working on Harbor Film, and what you make with Higgsfield goes there", False))
        # a tool it has not seen for this project is still asked about
        done = self.come(base.MADE["music"])
        self.assertEqual((done[0].action, [h["name"] for h in done[0].hints]), ("leave", ["Harbor Film"]))

    def test_it_can_be_told_never_to_go_by_the_project_you_are_on(self):
        harbor = self.reda.create_project("Harbor Film", code="HARBOR", template="film")
        self.reda.set_active(harbor["id"])
        self.come(base.MADE["clips"][3])
        self.reda.assign_loose(harbor["id"], cluster=self.waiting()[0]["cluster"])
        self.reda.cfg.set("context_filing", "never")
        done = self.come(base.MADE["clips"][5])
        self.assertEqual((done[0].action, done[0].waiting), ("leave", True))

    def test_files_made_in_the_same_run_go_together(self):
        self.reda.create_project("Harbor Film", code="HARBOR", template="film")
        # the clips are read before the still they start on: they wait, then follow it at once
        done = self.come(base.MADE["clips"][0], base.MADE["clips"][1], base.MADE["stills"][0])
        self.assertEqual([(d.action, d.reason.split(" as ")[0]) for d in done], [
            ("leave", "Nothing in it shows where it belongs"), ("leave", "Nothing in it shows where it belongs"),
            ("file", "its prompt mentions “harbor”, like Harbor Film"),
            ("file", "it starts on the same frame"), ("file", "it starts on the same frame")])
        self.assertEqual((self.in_downloads(), self.waiting()), ([], []))
        done = self.come(base.MADE["clips"][5])                # another shot, two minutes later, no clue of its own
        self.assertEqual(done[0].project_name, "Harbor Film")
        self.assertTrue(done[0].reason.startswith("it came in the same run as HARBOR_sh001"), done[0].reason)

    def test_when_the_run_and_the_project_you_are_on_disagree_it_asks(self):
        self.reda.create_project("Harbor Film", code="HARBOR", template="film")
        desert = self.reda.create_project("Desert Spot", template="film")
        self.come(base.MADE["stills"][0], base.MADE["clips"][0], base.MADE["clips"][1])
        self.reda.mind.learn(desert["id"], {"t:higgsfield": 2.0}, 2.0)        # Desert Spot gets Higgsfield clips too
        self.reda.set_active(desert["id"])
        done = self.come(base.MADE["clips"][5])
        self.assertEqual((done[0].action, sorted(h["name"] for h in done[0].hints)),
                         ("leave", ["Desert Spot", "Harbor Film"]))

    def test_it_looks_again_when_it_learns_something(self):
        names = [self.copy_as(n) for n in ("Nordlys_poster_v1.jpg", "Nordlys_poster_v2.jpg", "Nordlys teaser frame.jpg")]
        done = self.come(*names)
        self.assertEqual([d.action for d in done], ["leave"] * 3)
        self.assertEqual(len(self.in_downloads()), 3)
        self.assertEqual(self.reda.reconsider(), [])           # nothing new is known: nothing moves
        self.reda.create_project("Nordlys")
        self.assertTrue(self.reda.stale)
        moved = self.reda.reconsider()
        self.assertEqual(sorted((d.project_name, d.reason) for d in moved), [("Nordlys", "its name mentions Nordlys")] * 3)
        self.assertEqual((self.in_downloads(), self.waiting()), ([], []))
        self.reda.undo_batch(self.reda.db.one("SELECT id FROM batches ORDER BY ts DESC")["id"])
        self.assertEqual(len(self.in_downloads()), 3)          # and one click puts them back

    def test_files_you_wave_off_are_not_asked_about_again(self):
        self.reda.create_project("Nordlys")
        done = self.come(self.copy_as("holiday.jpg"))
        self.assertEqual(done[0].action, "leave")
        self.reda.dismiss_loose(cluster=self.waiting()[0]["cluster"])
        self.assertEqual(self.waiting(), [])
        self.reda.create_project("Holiday")
        self.assertEqual(self.reda.reconsider(), [])
        self.assertEqual(self.in_downloads(), ["holiday.jpg"])

    def test_photos_from_one_shoot_go_together(self):
        wedding = self.reda.create_project("Anna and Erik", template="photo")
        for i, when in enumerate(("2026:11:20 10:11:12", "2026:11:20 10:25:40", "2026:11:20 11:02:00")):
            name = "IMG_41%02d.jpg" % i
            self.copy_as(name)
            fixtures.with_exif(os.path.join(self.incoming, name), when=when)
        done = self.come("IMG_4100.jpg", "IMG_4101.jpg")
        rows = self.waiting()
        self.assertEqual(([d.action for d in done], len({r["cluster"] for r in rows})), (["leave", "leave"], 1))
        self.assertIn("Photo taken with Apple iPhone 15 Pro, 2026-11-20", rows[0]["about"])
        self.reda.assign_loose(wedding["id"], cluster=rows[0]["cluster"])
        done = self.come("IMG_4102.jpg")                       # taken half an hour later with the same camera
        self.assertEqual((done[0].project_name, done[0].reason.split(" as ")[0]),
                         ("Anna and Erik", "it was taken in the same shoot"))
        self.assertEqual(sorted(os.listdir(os.path.join(self.lib, "Anna and Erik", "Originals"))),
                         ["IMG_4100.jpg", "IMG_4101.jpg", "IMG_4102.jpg"])


class Care(Case):
    def plain(self, name, src="sfx"):
        """A file made on this computer: no download origin, nothing in it about a project."""
        shutil.copyfile(base.MADE[src], os.path.join(self.incoming, name))
        return name

    def side(self, name):
        with open(os.path.join(self.incoming, name), "wb") as fh:
            fh.write(b"analysis" * 64)
        return name

    def test_what_only_means_something_beside_a_file_goes_with_it(self):
        harbor = self.reda.create_project("Harbor Film", code="HARBOR", template="film")
        names = [self.plain("Harbor theme.wav"), self.side("Harbor theme.wav.asd"),
                 self.plain("Harbor poster.jpg", "reference"), self.side("Harbor poster.XMP")]
        done = [d for d in self.come(*names) if d.action == "file"]
        self.assertEqual(sorted(d.extras for d in done), [["Harbor poster.XMP"], ["Harbor theme.wav.asd"]])
        self.assertEqual(self.in_downloads(), [])
        for d in done:                                         # each one sits beside its file, named in step with it
            beside = d.dest + ".asd" if d.dest.endswith(".wav") else os.path.splitext(d.dest)[0] + ".XMP"
            self.assertTrue(os.path.isfile(d.dest) and os.path.isfile(beside), beside)
        self.assertEqual(self.reda.db.one("SELECT COUNT(*) AS n FROM batches WHERE count=2")["n"], 1)
        self.reda.undo_file(done[0].file_id)                   # putting one back brings its companion
        self.assertEqual(len(self.in_downloads()), 2)
        self.reda.undo_batch(self.reda.db.one("SELECT id FROM batches ORDER BY ts DESC")["id"])
        self.assertEqual(self.in_downloads(), sorted(names))
        # while a file waits, what belongs beside it waits with it, and goes when you say where
        for n in os.listdir(self.downloads):
            os.remove(os.path.join(self.downloads, n))
        done = self.come(self.plain("take 1.wav"), self.side("take 1.wav.asd"))
        self.assertEqual([(d.action, d.reason) for d in done],
                         [("leave", "Nothing in it shows where it belongs"), ("leave", "It belongs beside take 1.wav")])
        moved = self.reda.assign_loose(harbor["id"], ids=[self.waiting()[0]["id"]])
        self.assertEqual((moved[0].extras, self.in_downloads()), (["take 1.wav.asd"], []))

    def test_the_tidy_only_touches_what_arrived_after_reda_was_set_up(self):
        from reda import rescue
        self.fill()                                            # the mess that was there before
        self.w = self.watcher()
        before = (sorted(os.listdir(self.downloads)), sorted(os.listdir(self.desktop)))
        self.assertEqual(rescue.sweep(self.reda, 30), 0)
        self.assertEqual((sorted(os.listdir(self.downloads)), sorted(os.listdir(self.desktop))), before)
        with open(os.path.join(self.incoming, "Kvitto 5512.pdf"), "wb") as fh:
            fh.write(b"%PDF-1.4 kvitto")
        done = self.come("Kvitto 5512.pdf")                    # arrives, belongs to no project, is left alone
        self.assertEqual((done[0].action, done[0].reason), ("leave", "Not for a project"))
        self.assertEqual(rescue.sweep(self.reda, 30), 0)       # and stays, until it has gone untouched for 30 days
        long_ago = time.time() - 40 * 86400
        os.utime(os.path.join(self.downloads, "Kvitto 5512.pdf"), (long_ago, long_ago))
        self.reda.db.run("UPDATE loose SET seen=?, mtime=?", (long_ago, long_ago))
        self.assertEqual(rescue.sweep(self.reda, 30), 1)
        kept = os.path.join(self.lib, "_Sorted", "Invoices and receipts")
        self.assertEqual(os.listdir(os.path.join(kept, os.listdir(kept)[0])), ["Kvitto 5512.pdf"])
        self.assertEqual((sorted(os.listdir(self.downloads)), sorted(os.listdir(self.desktop))), before)


class Zips(Case):
    def test_a_zip_of_media_is_unpacked_once_reda_knows_where_it_goes(self):
        desert = self.reda.create_project("Desert Spot", template="film")
        shutil.copy2(base.MADE["stems_zip"], os.path.join(self.incoming, "Theme Stems.zip"))
        done = self.come("Theme Stems.zip")                    # nothing says which project: it waits, still zipped
        self.assertEqual([(d.action, d.waiting) for d in done], [("leave", True)])
        row = self.waiting()[0]
        self.assertEqual((self.in_downloads(), row["shown"], os.path.isdir(os.path.join(self.lib, "_Zips"))),
                         (["Theme Stems.zip"], 1, False))
        self.assertIn("Zip with 3 files, mostly audio", row["about"])
        moved = self.reda.assign_loose(desert["id"], cluster=row["cluster"])      # your answer unpacks it there
        self.assertEqual(([d.project_name for d in moved], self.in_downloads(), self.waiting()),
                         (["Desert Spot"] * 3, [], []))
        self.assertEqual(os.listdir(os.path.join(self.lib, "_Zips")), ["Theme Stems.zip"])       # the zip is kept

    def test_a_zip_that_says_which_project_it_is_for_is_unpacked_as_it_arrives(self):
        self.reda.create_project("Harbor Film", code="HARBOR", template="film")
        done = self.come(base.MADE["stems_zip"])
        self.assertEqual([(d.project_name, d.reason) for d in done],
                         [("Harbor Film", "it came in Harbor Theme Stems.zip; its name mentions Harbor Film")] * 3)
        self.reda.undo_batch(self.reda.db.one("SELECT id FROM batches ORDER BY ts DESC")["id"])
        self.assertEqual(self.in_downloads(), ["Harbor Theme Stems.zip"])


class OldFiles(Case):
    """What was lying around before Ordna came: a plan first, and only for what it understands."""

    def plan(self, real=False, **more):
        from reda import rescue
        opts = rescue.Options(min_age_minutes=1, scope="projects", **more)
        assets, _ = rescue.scan(self.reda, opts)
        return rescue.run(self.reda, assets, opts, real=real)

    def found(self):
        return self.reda.db.all("SELECT * FROM loose WHERE found=1 AND status='waiting' ORDER BY id")

    def test_a_rescue_moves_only_what_it_understands_and_asks_about_the_rest(self):
        harbor = self.reda.create_project("Harbor Film", code="HARBOR", template="film")
        self.fill()
        with open(os.path.join(self.desktop, "harbor_trailer_v03.xmp"), "wb") as fh:
            fh.write(b"<x:xmpmeta/>")
        os.utime(os.path.join(self.desktop, "harbor_trailer_v03.xmp"), (time.time() - 3600,) * 2)
        before = (sorted(os.listdir(self.downloads)), sorted(os.listdir(self.desktop)))
        plan = self.plan()
        self.assertEqual((sorted(os.listdir(self.downloads)), sorted(os.listdir(self.desktop))), before)
        self.assertEqual([(g["name"], g["project"]) for g in plan["groups"]], [("Harbor Film", True)])   # no holding folders
        rows = self.found()
        names = {r["name"] for r in rows}
        self.assertEqual(plan["asking"], {"files": len(rows), "groups": len({r["cluster"] for r in rows})})
        self.assertTrue({"ES_Low Tide - Mira Voss.mp3", "lighthouse-reference-04.jpg"} <= names, names)
        self.assertFalse(names & {"Invoice 20391.pdf", "Some App Installer.dmg", "Harbor Edit.prproj"})  # not work to ask about
        moving = {x["from"]: x for g in plan["groups"] for f in g["folders"] for x in f["examples"]}
        self.assertFalse(names & set(moving))
        self.assertEqual(moving["harbor_trailer_v03.mp4"]["with"], ["harbor_trailer_v03.xmp"])
        self.assertNotIn("harbor_trailer_v03.xmp", moving)
        # learning something never moves old files by itself: it changes the next plan
        self.reda.create_project("Lighthouse")
        self.assertEqual(self.reda.reconsider(), [])
        self.assertIn("lighthouse-reference-04.jpg", os.listdir(self.downloads))
        again = self.plan()
        self.assertEqual(sorted(g["name"] for g in again["groups"]), ["Harbor Film", "Lighthouse"])
        self.assertNotIn("lighthouse-reference-04.jpg", {r["name"] for r in self.found()})
        # an answer from you does move them: it is your decision about those files
        music = next(r for r in self.found() if r["name"] == "ES_Low Tide - Mira Voss.mp3")
        moved = self.reda.assign_loose(harbor["id"], cluster=music["cluster"])
        self.assertTrue(moved and all(d.project_name == "Harbor Film" for d in moved))
        self.assertNotIn("ES_Low Tide - Mira Voss.mp3", os.listdir(self.downloads))
        # what the plan said is what happens
        plan = self.plan()
        done = self.plan(real=True)
        self.assertEqual((done["counts"]["moved"], done["counts"]["left"]), (plan["counts"]["moved"], plan["counts"]["left"]))
        self.assertFalse(os.path.exists(os.path.join(self.desktop, "harbor_trailer_v03.xmp")))
        left = set(os.listdir(self.downloads)) | set(os.listdir(self.desktop))
        self.assertTrue({r["name"] for r in self.found()} <= left)
        self.assertFalse(os.path.isdir(os.path.join(self.lib, "_Unsorted")) or os.path.isdir(os.path.join(self.lib, "_Sorted")))
        self.reda.undo_batch(done["batch"])
        self.assertIn("harbor_trailer_v03.xmp", os.listdir(self.desktop))


class ReadsMore(unittest.TestCase):
    def setUp(self):
        import tempfile
        self.dir = tempfile.mkdtemp(dir=os.environ.get("REDA_TEST_DIR") or None)

    def test_it_looks_inside_zips_and_mail_and_reads_who_took_a_photo(self):
        from reda.analyze import analyze
        fixtures.code_zip(os.path.join(self.dir, "build-0.4.0.zip"))
        z = analyze(os.path.join(self.dir, "build-0.4.0.zip"))
        self.assertEqual(z.about["line"], "Zip with 4 files, mostly code, in a folder called Ordna")
        self.assertIn("Keeps Downloads", z.text)
        with open(os.path.join(self.dir, "offert.eml"), "w", encoding="utf-8") as fh:
            fh.write("From: Anna Berg <anna@example.com>\nSubject: Offert ljudmix\nContent-Type: text/plain; "
                     "charset=utf-8\n\nHej! Här kommer offerten för ljudmixen till filmen.\n")
        m = analyze(os.path.join(self.dir, "offert.eml"))
        self.assertEqual((m.kind, m.about["party"], m.about["line"]), ("mail", "Anna Berg", "Mail from Anna Berg: Offert ljudmix"))
        self.assertIn("ljudmixen", m.text)
        jpg = os.path.join(self.dir, "DSC08812.jpg")
        fixtures.still(jpg, "testsrc=s=320x240")
        self.assertEqual(analyze(jpg).about.get("line"), None)
        fixtures.with_exif(jpg, camera=("SONY", "ILCE-7M4"), when="2026:05:01 08:30:00")
        photo = analyze(jpg)
        self.assertEqual((photo.subkind, photo.probe["camera"], photo.about["line"]),
                         ("camera", "SONY ILCE-7M4", "Photo taken with SONY ILCE-7M4, 2026-05-01"))
        for name, body in (("broken.zip", b"PK nope"), ("empty.eml", b""), ("fake.jpg", b"\xff\xd8\xff\xe1\x00\x08Exif\x00\x00")):
            with open(os.path.join(self.dir, name), "wb") as fh:
                fh.write(body)
            self.assertIsNotNone(analyze(os.path.join(self.dir, name)))       # unreadable is not fatal


if __name__ == "__main__":
    unittest.main(verbosity=2)
