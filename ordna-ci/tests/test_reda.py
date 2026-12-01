"""End-to-end tests. Run with:  python3 -m unittest discover -s tests -v

They build a synthetic mess (test-pattern clips, sine tones, invented names),
then drive the same code the app runs: live filing, Rescue, undo, the editor
hand-off. ffmpeg is needed to build the fixtures.
"""
from __future__ import annotations

import gzip
import os
import shutil
import sys
import tempfile
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import fixtures  # noqa: E402

BASE = tempfile.mkdtemp(prefix="reda-tests-", dir=os.environ.get("REDA_TEST_DIR") or None)
MASTER = os.path.join(BASE, "master")
MADE = {}


def setUpModule():
    global MADE
    if not fixtures.FFMPEG:
        raise unittest.SkipTest("ffmpeg is needed to build the test media")
    MADE = fixtures.build(os.path.join(MASTER, "Downloads"), os.path.join(MASTER, "Desktop"))


def tearDownModule():
    shutil.rmtree(BASE, ignore_errors=True)


class Case(unittest.TestCase):
    """Each test gets its own copy of the mess, its own library and settings."""

    def setUp(self):
        self.root = tempfile.mkdtemp(prefix="case-", dir=BASE)
        self.downloads = os.path.join(self.root, "Downloads")
        self.desktop = os.path.join(self.root, "Desktop")
        self.incoming = os.path.join(self.root, "incoming")     # stands in for the internet
        shutil.copytree(os.path.join(MASTER, "Downloads"), self.incoming)
        shutil.copytree(os.path.join(MASTER, "Desktop"), os.path.join(self.root, "desk-src"))
        os.makedirs(self.downloads)
        os.makedirs(self.desktop)
        os.environ["REDA_HOME"] = os.path.join(self.root, "home")
        from reda.config import Config
        from reda.engine import Reda
        cfg = Config()
        cfg.data["library"] = os.path.join(self.root, "Library")
        cfg.data["watch"] = [{"path": self.downloads, "delay_minutes": 0},
                             {"path": self.desktop, "delay_minutes": 60}]
        cfg.data["settle_seconds"] = 0
        cfg.data["default_template"] = "film"      # most tests are about film projects
        cfg.data["follow_files"] = False           # switched on by the tests that are about it
        cfg.data["context_filing"] = "always"      # the plain rule; test_evidence.py covers the default
        cfg.data["focus_only"] = True              # 1.1 no longer offers that rule; the engine still knows it, and these tests file by it
        cfg.data["undecided"] = "inbox"
        cfg.data["autonomy"] = "guess"             # older tests: fair guesses are filed too
        cfg.data["onboarded"] = True               # the setup has been gone through
        cfg.data["setup"] = 1
        cfg.data["notifications"] = False
        cfg.save()
        self.reda = Reda(cfg)
        self.lib = cfg.library

    def tearDown(self):
        self.reda.close()

    # helpers ---------------------------------------------------------------
    def arrive(self, name, folder=None, src=None):
        """Simulate a finished download: the file appears under its final name."""
        src = os.path.join(src or self.incoming, name)
        dst = os.path.join(folder or self.downloads, name)
        shutil.copy2(src, dst)
        old = time.time() - 5
        os.utime(dst, (old, old))
        return dst

    def fill(self):
        for name in os.listdir(self.incoming):
            self.arrive(name)
        for name in os.listdir(os.path.join(self.root, "desk-src")):
            self.arrive(name, self.desktop, os.path.join(self.root, "desk-src"))
        # the fixture project file points at the master copy; point it here
        linked = os.path.join(self.desktop, "Sequence 01_3.mp4")
        xml = "<PremiereData><ActualMediaFilePath>%s</ActualMediaFilePath></PremiereData>" % linked
        with open(os.path.join(self.desktop, "Harbor Edit.prproj"), "wb") as fh:
            fh.write(gzip.compress(xml.encode()))
        old = time.time() - 3600
        for folder in (self.downloads, self.desktop):
            for name in os.listdir(folder):
                os.utime(os.path.join(folder, name), (old, old))

    def watcher(self):
        from reda.watcher import Watcher
        w = Watcher(self.reda)
        w.baseline()
        return w

    def pump(self, w, rounds=3):
        out = []
        for _ in range(rounds):
            out.extend(w.tick())
            time.sleep(0.05)
        return out

    def rel(self, path):
        return os.path.relpath(path, self.lib).replace(os.sep, "/")

    def files(self, **where):
        sql = "SELECT * FROM files WHERE 1=1" + "".join(" AND %s=?" % k for k in where)
        return self.reda.db.all(sql + " ORDER BY id", list(where.values()))


class LiveFiling(Case):
    def test_takes_of_one_shot_are_grouped_by_their_first_frame(self):
        p = self.reda.create_project("Harbor Film", code="HARBOR")
        self.reda.set_active(p["id"])
        w = self.watcher()
        clips = [os.path.basename(c) for c in MADE["clips"]]
        for c in clips:
            self.arrive(c)
        done = self.pump(w)
        self.assertEqual(len([d for d in done if d.action == "file"]), 6)
        names = sorted(os.listdir(os.path.join(self.lib, "Harbor Film", "02_Video")))
        self.assertEqual(names, [
            "HARBOR_sh001_t01_higgsfield.mp4", "HARBOR_sh001_t02_higgsfield.mp4",
            "HARBOR_sh001_t03_higgsfield.mp4", "HARBOR_sh002_t01_higgsfield.mp4",
            "HARBOR_sh002_t02_higgsfield.mp4", "HARBOR_sh003_t01_higgsfield.mp4"])
        self.assertEqual(os.listdir(self.downloads), [])

    def test_a_clip_joins_the_still_it_was_generated_from(self):
        p = self.reda.create_project("Harbor Film", code="HARBOR")
        self.reda.set_active(p["id"])
        w = self.watcher()
        still = os.path.basename(MADE["stills"][1])
        self.arrive(still)
        self.pump(w)
        self.arrive(os.path.basename(MADE["clips"][3]))
        self.pump(w)
        img = self.files(kind="image")[0]
        vid = self.files(kind="video")[0]
        group = self.reda.db.one("SELECT * FROM groups WHERE id=?", (vid["group_id"],))
        self.assertEqual(group["start_file_id"], img["id"])
        self.assertTrue(img["name"].startswith("HARBOR_mj_close-up-of-an-old-lighthouse"))
        self.assertIn("01_Stills/Midjourney", self.rel(img["path"]))

    def test_an_upscale_lands_beside_the_take_it_came_from(self):
        p = self.reda.create_project("Harbor Film", code="HARBOR")
        self.reda.set_active(p["id"])
        w = self.watcher()
        self.arrive(os.path.basename(MADE["clips"][0]))
        self.pump(w)
        self.reda.set_active(None)          # even with no project active, lineage decides
        self.arrive(os.path.basename(MADE["upscales"][0]))
        self.pump(w)
        names = sorted(os.listdir(os.path.join(self.lib, "Harbor Film", "02_Video")))
        self.assertEqual(names, ["HARBOR_sh001_t01_higgsfield.mp4",
                                 "HARBOR_sh001_t01_higgsfield_topaz-4k.mp4"])
        up = self.files(subkind="derived")[0]
        self.assertEqual(up["parent_id"], self.files(subkind="generated")[0]["id"])

    def test_a_repeat_download_is_set_aside_not_filed_twice(self):
        p = self.reda.create_project("Harbor Film")
        self.reda.set_active(p["id"])
        w = self.watcher()
        self.arrive(os.path.basename(MADE["clips"][1]))
        self.pump(w)
        self.arrive(os.path.basename(MADE["duplicate"]))
        done = self.pump(w)
        self.assertEqual([d.action for d in done], ["duplicate"])
        self.assertEqual(len(os.listdir(os.path.join(self.lib, "Harbor Film", "02_Video"))), 1)
        self.assertTrue(os.path.isdir(os.path.join(self.lib, "_Duplicates")))

    def test_the_name_outvotes_the_active_project(self):
        harbor = self.reda.create_project("Harbor Film", code="HARBOR")
        other = self.reda.create_project("Desert Spot", code="DESERT")
        self.reda.set_active(other["id"])
        w = self.watcher()
        self.arrive(os.path.basename(MADE["platform"][0]))
        self.arrive(os.path.basename(MADE["voice"][0]))
        self.arrive(os.path.basename(MADE["voice"][2]))       # 'Narrator': no project in the name
        self.pump(w)
        by_project = {f["original_name"]: f["project_id"] for f in self.files()}
        self.assertEqual(by_project[os.path.basename(MADE["platform"][0])], harbor["id"])
        self.assertEqual(by_project[os.path.basename(MADE["voice"][0])], harbor["id"])
        self.assertEqual(by_project[os.path.basename(MADE["voice"][2])], other["id"])
        voice = [f for f in self.files() if f["subkind"] == "voice" and f["project_id"] == harbor["id"]][0]
        self.assertIn("04_Audio/Voice/HARBOR - Keeper (Old)", self.rel(voice["path"]))
        self.assertEqual(voice["name"], "HARBOR_vo_harbor-keeper-old_20261120-091502.mp3")

    def test_audio_is_sorted_into_voice_music_and_effects(self):
        p = self.reda.create_project("Harbor Film")
        self.reda.set_active(p["id"])
        w = self.watcher()
        for key in ("music", "sfx"):
            self.arrive(os.path.basename(MADE[key]))
        self.pump(w)
        audio = os.path.join(self.lib, "Harbor Film", "04_Audio")
        self.assertEqual(os.listdir(os.path.join(audio, "Music")), ["ES_Low Tide - Mira Voss.mp3"])
        self.assertEqual(os.listdir(os.path.join(audio, "SFX")),
                         ["ES_Waves, Ocean, Calm 02 - Epidemic Sound.wav"])
        row = self.files(subkind="music")[0]
        self.assertNotIn("secret", row["source_url"])          # download tokens are not kept

    def test_what_is_not_media_stays_where_it_is(self):
        p = self.reda.create_project("Harbor Film")
        self.reda.set_active(p["id"])
        w = self.watcher()
        names = [os.path.basename(g) for g in MADE["general"]]
        for n in names:
            self.arrive(n)
        done = self.pump(w)
        self.assertTrue(all(d.action == "leave" for d in done))
        self.assertEqual(sorted(os.listdir(self.downloads)), sorted(names))

    def test_only_new_arrivals_are_touched(self):
        self.arrive(os.path.basename(MADE["clips"][0]))        # there before Ordna started
        p = self.reda.create_project("Harbor Film")
        self.reda.set_active(p["id"])
        w = self.watcher()
        self.arrive(os.path.basename(MADE["clips"][5]))
        self.pump(w)
        self.assertEqual(os.listdir(self.downloads), [os.path.basename(MADE["clips"][0])])

    def test_half_finished_downloads_wait(self):
        p = self.reda.create_project("Harbor Film")
        self.reda.set_active(p["id"])
        w = self.watcher()
        name = os.path.basename(MADE["clips"][0])
        part = self.arrive(name)
        os.rename(part, part + ".crdownload")
        self.assertEqual(self.pump(w), [])
        os.rename(part + ".crdownload", part)
        done = self.pump(w)
        self.assertEqual([d.action for d in done], ["file"])

    def test_no_active_project_means_the_inbox_then_one_move_files_it(self):
        w = self.watcher()
        for c in MADE["clips"][:3]:
            self.arrive(os.path.basename(c))
        self.pump(w)
        self.assertEqual(len(os.listdir(os.path.join(self.lib, "_Inbox"))), 3)
        p = self.reda.create_project("Harbor Film", code="HARBOR")
        self.reda.assign([f["id"] for f in self.files(status="inbox")], p["id"])
        self.assertEqual(sorted(os.listdir(os.path.join(self.lib, "Harbor Film", "02_Video"))),
                         ["HARBOR_sh001_t01_higgsfield.mp4", "HARBOR_sh001_t02_higgsfield.mp4",
                          "HARBOR_sh001_t03_higgsfield.mp4"])
        self.assertEqual(os.listdir(os.path.join(self.lib, "_Inbox")), [])

    def test_paused_means_hands_off(self):
        p = self.reda.create_project("Harbor Film")
        self.reda.set_active(p["id"])
        self.reda.cfg.set("paused", True)
        w = self.watcher()
        self.arrive(os.path.basename(MADE["clips"][0]))
        self.assertEqual(self.pump(w), [])
        self.reda.cfg.set("paused", False)
        self.assertEqual(len(self.pump(w)), 1)

    def test_a_media_zip_is_unpacked_and_its_contents_filed(self):
        p = self.reda.create_project("Harbor Film")
        self.reda.set_active(p["id"])
        w = self.watcher()
        self.arrive("Harbor Theme Stems.zip")
        self.arrive("website-build.zip")
        self.pump(w)
        stems = os.path.join(self.lib, "Harbor Film", "04_Audio", "Stems")
        self.assertEqual(len(os.listdir(stems)), 3)
        self.assertEqual(os.listdir(os.path.join(self.lib, "_Zips")), ["Harbor Theme Stems.zip"])
        self.assertEqual(os.listdir(self.downloads), ["website-build.zip"])
        self.assertEqual({f["source"] for f in self.files(subkind="stems")}, {"suno"})

    def test_desktop_files_get_their_grace_period_and_screenshots_their_own(self):
        p = self.reda.create_project("Harbor Film")
        self.reda.set_active(p["id"])
        w = self.watcher()
        src = os.path.join(self.root, "desk-src")
        fresh = self.arrive("harbor_trailer_v03.mp4", self.desktop, src)
        shot = self.arrive("Screenshot 2026-11-20 at 10.11.10.png", self.desktop, src)
        os.utime(fresh, None)
        os.utime(shot, None)
        self.assertEqual(self.pump(w, rounds=30), [])           # both too fresh
        hour_ago = time.time() - 3700
        os.utime(fresh, (hour_ago, hour_ago))
        os.utime(shot, (hour_ago, hour_ago))
        w.pending[fresh]["first"] = w.pending[shot]["first"] = hour_ago
        done = self.pump(w, rounds=30)
        self.assertEqual(sorted(d.action for d in done), ["file", "screenshot"])
        self.assertTrue(os.path.exists(os.path.join(self.lib, "Harbor Film", "08_Exports",
                                                    "harbor_trailer_v03.mp4")))


class AnyKindOfWork(Case):
    """Ordna is not only for film. A general project takes documents too."""

    def test_a_general_project_files_documents_and_leaves_names_alone(self):
        p = self.reda.create_project("Flat Renovation", template="general")
        self.reda.set_active(p["id"])
        w = self.watcher()
        for name in ("Invoice 20391.pdf", "notes.txt", "website-build.zip", "Some App Installer.dmg",
                     os.path.basename(MADE["clips"][0]), os.path.basename(MADE["reference"]),
                     os.path.basename(MADE["music"])):
            self.arrive(name)
        with open(os.path.join(self.downloads, "Budget 2026.xlsx"), "wb") as fh:
            fh.write(b"PK-not-really-a-sheet")
        old = time.time() - 5
        os.utime(os.path.join(self.downloads, "Budget 2026.xlsx"), (old, old))
        self.pump(w)
        root = os.path.join(self.lib, "Flat Renovation")
        self.assertEqual(sorted(os.listdir(os.path.join(root, "Documents"))), ["Invoice 20391.pdf", "notes.txt"])
        self.assertEqual(os.listdir(os.path.join(root, "Spreadsheets")), ["Budget 2026.xlsx"])
        self.assertEqual(os.listdir(os.path.join(root, "Archives")), ["website-build.zip"])
        self.assertEqual(os.listdir(os.path.join(root, "Video")), [os.path.basename(MADE["clips"][0])])
        self.assertEqual(os.listdir(os.path.join(root, "Images")), ["lighthouse-reference-04.jpg"])
        self.assertEqual(os.listdir(os.path.join(root, "Audio")), ["ES_Low Tide - Mira Voss.mp3"])
        self.assertEqual(os.listdir(self.downloads), ["Some App Installer.dmg"])     # installers never
        self.assertEqual(self.reda.db.all("SELECT * FROM groups WHERE kind='shot'"), [])

    def test_each_kind_of_project_has_its_own_folders(self):
        design = self.reda.create_project("Brand Refresh", template="design")
        music = self.reda.create_project("Harbor EP", template="music")
        w = self.watcher()
        self.reda.set_active(design["id"])
        self.arrive(os.path.basename(MADE["stills"][0]))
        self.arrive(os.path.basename(MADE["reference"]))
        self.pump(w)
        self.reda.set_active(music["id"])
        self.arrive("Harbor Theme Stems.zip")
        self.arrive(os.path.basename(MADE["voice"][2]))
        self.pump(w)
        brand = os.path.join(self.lib, "Brand Refresh")
        self.assertEqual(len(os.listdir(os.path.join(brand, "Generated", "Midjourney"))), 1)
        self.assertEqual(os.listdir(os.path.join(brand, "References")), ["lighthouse-reference-04.jpg"])
        ep = os.path.join(self.lib, "Harbor EP")
        self.assertEqual(len(os.listdir(os.path.join(ep, "Stems"))), 3)
        self.assertEqual(len(os.listdir(os.path.join(ep, "Vocals and voice"))), 1)

    def test_a_film_project_still_leaves_paperwork_alone(self):
        p = self.reda.create_project("Harbor Film", template="film")
        self.reda.set_active(p["id"])
        w = self.watcher()
        self.arrive("Invoice 20391.pdf")
        done = self.pump(w)
        self.assertEqual([(d.action, d.reason) for d in done], [("leave", "Not for a project")])

    def test_rescue_files_named_paperwork_and_can_tidy_the_rest_by_kind(self):
        from reda import rescue
        self.fill()
        self.reda.create_project("Flat Renovation", template="general")
        for name in ("flat-renovation quote.pdf", "Flat Renovation - floor plan.png", "random receipt.pdf"):
            with open(os.path.join(self.downloads, name), "wb") as fh:
                fh.write(name.encode() * 40)
            old = time.time() - 9000
            os.utime(os.path.join(self.downloads, name), (old, old))
        opts = rescue.Options(min_age_minutes=1, sweep_general=True)
        assets, _ = rescue.scan(self.reda, opts)
        rescue.run(self.reda, assets, opts, real=True)
        root = os.path.join(self.lib, "Flat Renovation")
        self.assertEqual(os.listdir(os.path.join(root, "Documents")), ["flat-renovation quote.pdf"])
        self.assertEqual(os.listdir(os.path.join(root, "Images")), ["Flat Renovation - floor plan.png"])
        # a receipt is kept with the other receipts, a year at a time; plain documents by month
        self.assertEqual(sorted(os.listdir(os.path.join(self.lib, "_Sorted", "Invoices and receipts",
                                                        time.strftime("%Y")))),
                         ["Invoice 20391.pdf", "random receipt.pdf"])
        docs = os.path.join(self.lib, "_Sorted", "Documents")
        self.assertIn("notes.txt", [f for _, _, fs in os.walk(docs) for f in fs])
        self.assertEqual(os.listdir(self.downloads), [])


class Upgrades(unittest.TestCase):
    def test_a_database_from_the_first_version_still_opens(self):
        import sqlite3
        import tempfile
        from reda.config import Config
        from reda.engine import Reda
        home = tempfile.mkdtemp(dir=os.environ.get("REDA_TEST_DIR") or None)
        old = sqlite3.connect(os.path.join(home, "reda.db"))        # as 0.1 made it: fewer columns
        old.executescript("""CREATE TABLE projects(id INTEGER PRIMARY KEY, name TEXT, code TEXT, aliases TEXT,
            keywords TEXT, root TEXT, created_at REAL, archived INTEGER NOT NULL DEFAULT 0);
            CREATE TABLE files(id INTEGER PRIMARY KEY, project_id INTEGER, path TEXT, name TEXT, status TEXT);
            INSERT INTO projects(name, code, aliases, keywords, root) VALUES('Old One', 'OLD', '[]', '[]', '/tmp/x');""")
        old.commit()
        old.close()
        cfg = Config(home)
        cfg.data["library"] = os.path.join(home, "Library")
        reda = Reda(cfg)
        try:
            self.assertEqual(reda.db.projects()[0]["template"], "general")
            self.assertEqual(reda.create_project("Blick")["name"], "Blick")
        finally:
            reda.close()


class Smarter(Case):
    def test_it_learns_from_your_corrections(self):
        harbor = self.reda.create_project("Harbor Film", code="HARBOR")
        desert = self.reda.create_project("Desert Spot", code="DESERT")
        self.reda.set_active(harbor["id"])
        w = self.watcher()
        narrator = os.path.join(self.incoming, os.path.basename(MADE["voice"][2]))
        takes = []
        for hhmm in ("12_00_00", "12_05_00", "12_10_00"):
            name = "ElevenLabs_2026-11-21T%s_Narrator_ivc_sp100_s50_sb75_v3.mp3" % hhmm
            with open(narrator, "rb") as src, open(os.path.join(self.incoming, name), "wb") as dst:
                dst.write(src.read() + hhmm.encode())            # same voice, different lines
            takes.append(name)
        for name in takes[:2]:
            self.arrive(name)
        self.pump(w)
        rows = self.files(subkind="voice")
        self.assertEqual({r["project_id"] for r in rows}, {harbor["id"]})       # went to the active project
        self.reda.assign([rows[0]["id"]], desert["id"])                          # you correct one...
        self.reda.assign([rows[1]["id"]], desert["id"])                          # ...and another
        self.arrive(takes[2])
        done = self.pump(w)
        self.assertEqual([(d.project_name, d.reason) for d in done],
                         [("Desert Spot", "you filed files like it in Desert Spot before")])

    def test_one_correction_is_not_yet_a_rule(self):
        harbor = self.reda.create_project("Harbor Film")
        desert = self.reda.create_project("Desert Spot")
        self.reda.set_active(harbor["id"])
        w = self.watcher()
        self.arrive(os.path.basename(MADE["voice"][2]))
        self.pump(w)
        self.reda.assign([self.files()[0]["id"]], desert["id"])
        self.arrive(os.path.basename(MADE["exports"][1]), src=os.path.join(self.root, "desk-src"))
        self.pump(w)
        self.assertEqual(self.files(kind="video")[0]["project_id"], harbor["id"])
        # and nothing is ever learned from a tool's own boilerplate file names
        from reda.analyze import analyze
        from reda.engine import learn_keys
        self.assertEqual(learn_keys(analyze(os.path.join(self.incoming, os.path.basename(MADE["clips"][0])))), [])

    def test_it_follows_you_when_your_downloads_move_to_another_project(self):
        harbor = self.reda.create_project("Harbor Film", code="HARBOR")
        desert = self.reda.create_project("Desert Spot", code="DESERT")
        self.reda.cfg.set("follow_files", True)
        self.reda.set_active(desert["id"])
        w = self.watcher()
        self.arrive(os.path.basename(MADE["platform"][0]))       # named for Harbor
        self.pump(w)
        self.assertEqual(self.reda.cfg.get("active_project"), desert["id"])     # one file is not a move
        self.arrive(os.path.basename(MADE["voice"][0]))          # named for Harbor again
        self.pump(w)
        self.assertEqual(self.reda.cfg.get("active_project"), harbor["id"])
        self.arrive(os.path.basename(MADE["clips"][5]))          # no name at all
        self.pump(w)
        clip = [f for f in self.files(kind="video") if f["source"] == "higgsfield"][0]
        self.assertEqual(clip["project_id"], harbor["id"])


class Undo(Case):
    def test_undo_puts_a_file_back_and_reda_then_leaves_it_alone(self):
        p = self.reda.create_project("Harbor Film")
        self.reda.set_active(p["id"])
        w = self.watcher()
        name = os.path.basename(MADE["clips"][0])
        self.arrive(name)
        self.pump(w)
        fid = self.files()[0]["id"]
        self.assertTrue(self.reda.undo_file(fid))
        self.assertEqual(os.listdir(self.downloads), [name])
        self.assertFalse(os.path.exists(os.path.join(self.lib, "Harbor Film", "02_Video")))
        self.assertEqual(self.pump(w), [])                      # not filed again
        self.assertEqual(self.files()[0]["status"], "undone")

    def test_undoing_a_move_between_projects_restores_the_first_filing(self):
        a = self.reda.create_project("Harbor Film", code="HARBOR")
        b = self.reda.create_project("Desert Spot", code="DESERT")
        self.reda.set_active(a["id"])
        w = self.watcher()
        self.arrive(os.path.basename(MADE["clips"][5]))
        self.pump(w)
        row = self.files()[0]
        first_path = row["path"]
        self.reda.assign([row["id"]], b["id"])
        moved = self.files()[0]
        self.assertEqual(moved["project_id"], b["id"])
        self.assertTrue(moved["name"].startswith("DESERT_sh001_t01"))
        self.assertTrue(self.reda.undo_file(row["id"]))
        back = self.files()[0]
        self.assertEqual((back["project_id"], back["path"]), (a["id"], first_path))
        self.assertTrue(os.path.exists(first_path))


class Rescue(Case):
    def options(self, **kw):
        from reda import rescue
        return rescue.Options(min_age_minutes=1, **kw)

    def test_preview_changes_nothing_and_matches_what_then_happens(self):
        from reda import rescue
        self.fill()
        self.reda.create_project("Harbor Film", code="HARBOR")
        before = sorted(os.listdir(self.downloads)) + sorted(os.listdir(self.desktop))
        opts = self.options()
        assets, complete = rescue.scan(self.reda, opts)
        self.assertTrue(complete)
        plan = rescue.run(self.reda, assets, opts, real=False)
        self.assertEqual(sorted(os.listdir(self.downloads)) + sorted(os.listdir(self.desktop)), before)
        self.assertEqual(self.files(), [])
        self.assertFalse(os.path.exists(os.path.join(self.lib, "_Unsorted")))
        done = rescue.run(self.reda, assets, opts, real=True)
        self.assertEqual(plan["counts"], done["counts"])
        self.assertEqual([(g["name"], g["count"]) for g in plan["groups"]],
                         [(g["name"], g["count"]) for g in done["groups"]])

    def test_rescue_files_by_name_then_by_picture_then_by_lineage(self):
        from reda import rescue
        self.fill()
        self.reda.create_project("Harbor Film", code="HARBOR")
        opts = self.options()
        assets, _ = rescue.scan(self.reda, opts)
        rescue.run(self.reda, assets, opts, real=True)
        video = sorted(os.listdir(os.path.join(self.lib, "Harbor Film", "02_Video")))
        # the still whose prompt says 'harbor' pulls its three takes and their upscale with it
        self.assertIn("HARBOR_sh001_t01_higgsfield.mp4", video)
        self.assertIn("HARBOR_sh001_t03_higgsfield.mp4", video)
        self.assertIn("HARBOR_sh001_t01_higgsfield_topaz-4k.mp4", video)
        self.assertIn("HARBOR_sh002_t01_seedance-20.mp4", video)
        self.assertEqual(len(video), 6)
        # clips nothing ties to a project are held by tool and month, not guessed at
        held = os.path.join(self.lib, "_Unsorted", "Higgsfield")
        self.assertEqual(sum(len(f) for _, _, f in os.walk(held)), 3)
        self.assertEqual(len(os.listdir(os.path.join(self.lib, "_Screenshots", "2026-11"))) if
                         os.path.isdir(os.path.join(self.lib, "_Screenshots", "2026-11")) else
                         sum(len(f) for _, _, f in os.walk(os.path.join(self.lib, "_Screenshots"))), 3)
        self.assertEqual(sum(len(f) for _, _, f in os.walk(os.path.join(self.lib, "_Duplicates"))), 1)

    def test_media_an_edit_links_to_is_never_moved(self):
        from reda import rescue
        self.fill()
        self.reda.create_project("Harbor Film")
        opts = self.options(sweep_general=True)
        assets, _ = rescue.scan(self.reda, opts)
        report = rescue.run(self.reda, assets, opts, real=True)
        self.assertTrue(os.path.exists(os.path.join(self.desktop, "Sequence 01_3.mp4")))
        self.assertTrue(os.path.exists(os.path.join(self.desktop, "Harbor Edit.prproj")))
        self.assertEqual(report["counts"]["in_use"], 1)
        self.assertEqual(sorted(os.listdir(self.desktop)), ["Harbor Edit.prproj", "Sequence 01_3.mp4"])
        # with the general tidy on, Downloads ends up empty
        self.assertEqual(os.listdir(self.downloads), [])
        self.assertTrue(os.path.isdir(os.path.join(self.lib, "_Sorted", "Documents")))

    def test_one_click_undoes_a_whole_rescue(self):
        from reda import rescue
        self.fill()
        self.reda.create_project("Harbor Film")
        before = (sorted(os.listdir(self.downloads)), sorted(os.listdir(self.desktop)))
        opts = self.options(sweep_general=True, unzip=True)
        assets, _ = rescue.scan(self.reda, opts)
        report = rescue.run(self.reda, assets, opts, real=True)
        self.assertGreater(report["counts"]["moved"], 25)
        result = self.reda.undo_batch(report["batch"])
        self.assertEqual(result["missing"], 0)
        after = (sorted(os.listdir(self.downloads)), sorted(os.listdir(self.desktop)))
        self.assertEqual(before, after)

    def test_files_put_back_by_undo_are_not_grabbed_again_by_the_watcher(self):
        from reda import rescue
        self.fill()
        self.reda.create_project("Harbor Film")
        w = self.watcher()
        before = (sorted(os.listdir(self.downloads)), sorted(os.listdir(self.desktop)))
        opts = self.options()
        assets, _ = rescue.scan(self.reda, opts)
        report = rescue.run(self.reda, assets, opts, real=True)
        w.baseline()
        self.pump(w)
        self.reda.undo_batch(report["batch"])
        for folder in (self.downloads, self.desktop):
            for name in os.listdir(folder):
                old = time.time() - 9000
                os.utime(os.path.join(folder, name), (old, old))
        self.assertEqual(self.pump(w, rounds=6), [])
        self.assertEqual((sorted(os.listdir(self.downloads)), sorted(os.listdir(self.desktop))), before)

    def test_time_guess_is_opt_in(self):
        from reda import rescue
        self.fill()
        self.reda.create_project("Harbor Film", code="HARBOR")
        assets, _ = rescue.scan(self.reda, self.options())
        off = rescue.run(self.reda, assets, self.options(), real=False)
        on = rescue.run(self.reda, assets, self.options(time_guess=True), real=False)
        count = lambda rep: sum(g["count"] for g in rep["groups"] if g["name"] == "Harbor Film")
        self.assertGreater(count(on), count(off))

    def test_recurring_names_are_offered_as_projects(self):
        from reda import rescue
        self.fill()
        assets, _ = rescue.scan(self.reda, self.options())
        plan = rescue.run(self.reda, assets, self.options(), real=False)
        self.assertIn("harbor", [s["key"] for s in plan["suggestions"]])

    def test_loose_folders_can_be_swept_too(self):
        from reda import rescue
        self.fill()
        os.makedirs(os.path.join(self.downloads, "old unzipped thing", "inner"))
        old = time.time() - 86400
        os.utime(os.path.join(self.downloads, "old unzipped thing"), (old, old))
        opts = self.options(include_folders=True)
        assets, _ = rescue.scan(self.reda, opts)
        report = rescue.run(self.reda, assets, opts, real=True)
        self.assertFalse(os.path.exists(os.path.join(self.downloads, "old unzipped thing")))
        self.reda.undo_batch(report["batch"])
        self.assertTrue(os.path.isdir(os.path.join(self.downloads, "old unzipped thing", "inner")))


class Handoff(Case):
    def test_the_editor_files_list_what_was_filed(self):
        from reda import bridge
        p = self.reda.create_project("Harbor Film", code="HARBOR")
        self.reda.set_active(p["id"])
        w = self.watcher()
        for c in MADE["clips"][:2]:
            self.arrive(os.path.basename(c))
        self.arrive(os.path.basename(MADE["voice"][0]))
        self.pump(w)
        root = bridge.bridge_dir(self.reda.cfg)
        def read(*parts):
            with open(os.path.join(root, *parts)) as fh:
                return fh.read()
        index = read("index.tsv").strip().split("\t")
        self.assertEqual(index[:4], ["harbor-film", "Harbor Film", "HARBOR", "1"])
        rows = [l.split("\t") for l in read("projects", "harbor-film.tsv").splitlines()]
        self.assertEqual(len(rows), 3)
        video = [r for r in rows if r[7] == "video"]
        self.assertEqual({(r[0], r[3], r[4]) for r in video}, {("02_Video", "sh001", "1"), ("02_Video", "sh001", "2")})
        relink = read("relink.tsv").splitlines()
        self.assertEqual(len(relink), 3)
        self.assertTrue(relink[0].split("\t")[0].startswith(self.downloads))

    def test_the_active_project_follows_the_editor(self):
        from reda import bridge
        a = self.reda.create_project("Harbor Film")
        self.reda.create_project("Desert Spot")
        w = self.watcher()
        root = bridge.bridge_dir(self.reda.cfg)
        with open(os.path.join(root, "status-resolve.tsv"), "w") as fh:
            fh.write("project\tharbor_film_v2_final\ntime\t0\n")
        w.tick()
        self.assertEqual(self.reda.cfg.get("active_project"), a["id"])


class Details(unittest.TestCase):
    def test_project_names_match_whole_words_only(self):
        from reda.engine import alias_hit, tokens
        self.assertTrue(alias_hit("Dolly Style", tokens("dollystyle_group_neutral")))
        self.assertTrue(alias_hit("dollystyle", tokens("Dolly Style - Habibi")))
        self.assertTrue(alias_hit("DINOS", tokens("dinos_trailer_engelska")))
        self.assertFalse(alias_hit("DINOS", tokens("a_real_dinosaur_sitting")))
        self.assertFalse(alias_hit("ape", tokens("landscape_wide")))

    def test_project_files_report_what_they_link(self):
        from reda.refs import extract_paths
        d = tempfile.mkdtemp(dir=BASE)
        pr = os.path.join(d, "a.prproj")
        xml = ("<P><ActualMediaFilePath>/Users/x/Desktop/Shot &amp; One.mov</ActualMediaFilePath>"
               "<FilePath>/Volumes/SSD/Footage/C0001.MP4</FilePath></P>")
        with open(pr, "wb") as fh:
            fh.write(gzip.compress(xml.encode()))
        self.assertEqual(extract_paths(pr), {"/Users/x/Desktop/Shot & One.mov", "/Volumes/SSD/Footage/C0001.MP4"})
        ae = os.path.join(d, "b.aep")
        with open(ae, "wb") as fh:
            fh.write(b"RIFX\x00\x00junk\x00/Users/x/Desktop/plate_01.mov\x00more" +
                     "/Users/x/Movies/wide.mp4".encode("utf-16-le") + b"\x00\x00")
        found = extract_paths(ae)
        self.assertIn("/Users/x/Desktop/plate_01.mov", found)
        self.assertIn("/Users/x/Movies/wide.mp4", found)

    def test_unsafe_zips_are_refused(self):
        import zipfile
        from reda import ziputil
        d = tempfile.mkdtemp(dir=BASE)
        bad = os.path.join(d, "bad.zip")
        with zipfile.ZipFile(bad, "w") as zf:
            zf.writestr("../../escape.wav", b"x")
        self.assertIsNone(ziputil.media_members(bad))
        mixed = os.path.join(d, "mixed.zip")
        with zipfile.ZipFile(mixed, "w") as zf:
            zf.writestr("a.wav", b"x")
            zf.writestr("run.sh", b"x")
        self.assertIsNone(ziputil.media_members(mixed))


if __name__ == "__main__":
    unittest.main(verbosity=2)
