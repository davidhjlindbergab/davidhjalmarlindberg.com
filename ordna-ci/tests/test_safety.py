"""Moving files safely: knowing where a folder lives and who sees it, never overwriting or
losing a file, asking before anything goes where other people work, and the first-run setup."""
from __future__ import annotations

import json
import os
import shutil
import sys
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fixtures  # noqa: E402
import test_evidence  # noqa: E402
import test_reda as base  # noqa: E402

setUpModule = base.setUpModule


def touch(path, body=b"x" * 64):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as fh:
        fh.write(body)
    return path


class Case(test_evidence.Case):
    """Ordna as it ships: sure of itself before it moves, with a made-up home folder that has
    a Dropbox with a company account, a Google Drive and iCloud in it."""

    def setUp(self):
        super().setUp()
        self.reda.cfg.data["autonomy"] = "sure"
        self.home = os.path.realpath(os.path.join(self.root, "user"))
        os.environ["REDA_USER_HOME"] = self.home
        cs = os.path.join(self.home, "Library", "CloudStorage")
        self.acme = os.path.join(cs, "Dropbox-Acme Studio", "Clients", "Acme Spot")
        for name in ("A001.mp4", "A002.mp4", "A003.mp4"):
            touch(os.path.join(self.acme, "Footage", name))
        for name in ("brief.pdf", "budget.pdf"):
            touch(os.path.join(self.acme, "Docs", name), b"%PDF-1.4 " + name.encode())
        self.solo = os.path.join(cs, "Dropbox", "Own Film")
        touch(os.path.join(self.solo, "notes.txt"))
        touch(os.path.join(cs, "Dropbox", "With Others", ".dropbox"))
        os.makedirs(os.path.join(cs, "GoogleDrive-me@example.com", "Shared drives", "Studio", "Job"))
        os.makedirs(os.path.join(cs, "GoogleDrive-me@example.com", "My Drive", "Mine"))
        os.makedirs(os.path.join(self.home, "Library", "Mobile Documents", "com~apple~CloudDocs"))
        os.makedirs(os.path.join(self.home, "Desktop"))

    def tearDown(self):
        os.environ.pop("REDA_USER_HOME", None)
        super().tearDown()

    def team(self, filing=""):
        from reda import homes
        p = self.reda.adopt(self.acme, template="film")
        homes.learn(self.reda, p["id"])
        if filing:
            self.reda.update_project(p["id"], filing=filing)
        return self.reda.db.project(p["id"])

    def doc(self, name, text="Storyboard for the spot."):
        fixtures.pdf(os.path.join(self.incoming, name), text)
        return name


@unittest.skipIf(os.name == "nt", "macOS cloud folders and volumes; Windows' own places are checked in windows/ci/smoke.py")
class Places(Case):
    def test_it_knows_where_a_folder_lives_and_who_may_see_it(self):
        from reda import places
        cs = os.path.join(self.home, "Library", "CloudStorage")
        nas, ssd = os.path.join(self.root, "vol", "Jobs"), os.path.join(self.root, "vol", "SSD")
        table = {nas: ("smbfs", "//david@nas.local/Jobs"), ssd: ("apfs", "/dev/disk4s1")}
        got = {}
        for name, path in (("local", self.downloads), ("solo", self.solo), ("acme", self.acme),
                           ("marked", os.path.join(cs, "Dropbox", "With Others", "Sub")),
                           ("gshared", os.path.join(cs, "GoogleDrive-me@example.com", "Shared drives", "Studio", "Job")),
                           ("gmine", os.path.join(cs, "GoogleDrive-me@example.com", "My Drive", "Mine")),
                           ("icloud", os.path.join(self.home, "Library", "Mobile Documents", "com~apple~CloudDocs", "x")),
                           ("nas", os.path.join(nas, "Film")), ("ssd", os.path.join(ssd, "Film"))):
            w = places.where(path, table=table)
            got[name] = (w["kind"], w["label"], w["shared"])
        self.assertEqual(got, {
            "local": ("local", "This Mac", "no"), "solo": ("cloud", "Dropbox", "unknown"),
            "acme": ("cloud", "Dropbox", "likely"), "marked": ("cloud", "Dropbox", "yes"),
            "gshared": ("cloud", "Google Drive", "yes"), "gmine": ("cloud", "Google Drive", "unknown"),
            "icloud": ("cloud", "iCloud Drive", "no"), "nas": ("network", "Jobs", "likely"),
            "ssd": ("external", "SSD", "no")})
        self.assertEqual(places.where(self.acme)["why"], "It is in the Dropbox of Acme Studio, where team folders live.")
        # the Desktop kept in iCloud: iCloud Drive holds a link to it
        self.assertEqual(places.where(os.path.join(self.home, "Desktop"))["kind"], "local")
        os.symlink(os.path.join(self.home, "Desktop"),
                   os.path.join(self.home, "Library", "Mobile Documents", "com~apple~CloudDocs", "Desktop"))
        self.assertEqual(places.where(os.path.join(self.home, "Desktop"))["label"], "iCloud Drive")
        found = [(s["label"], s["account"], s["shared"]) for s in places.services()]
        self.assertEqual(found, [("Dropbox", "", "unknown"), ("Dropbox", "Acme Studio", "likely"),
                                 ("Google Drive", "me@example.com", "unknown"), ("iCloud Drive", "", "no")])
        self.assertTrue(places.pointer("Budget.gsheet").startswith("It is a link to a Google Sheets document"))
        self.assertEqual((places.pointer("Budget.xlsx"), places.connected("/Volumes/Not Here/x"), places.connected(self.home)),
                         ("", False, True))

    def test_folders_reda_may_tidy_and_places_the_library_may_live(self):
        from reda import setup
        cs = os.path.join(self.home, "Library", "CloudStorage")
        check = lambda p, **k: setup.check_watch(self.reda, p, **k)       # noqa: E731
        self.assertEqual(check(self.downloads)["level"], "ok")
        self.assertEqual((check(self.lib)["level"], check(self.root)["level"]), ("no", "no"))    # the library; a folder holding it
        self.assertEqual(check(self.home)["level"], "no")                  # a whole home folder
        shared = check(os.path.join(cs, "GoogleDrive-me@example.com", "Shared drives", "Studio", "Job"))
        self.assertEqual(shared["level"], "no")
        self.assertIn("would take them away from everyone else", shared["message"])
        self.assertEqual(check(os.path.join(cs, "Dropbox-Acme Studio", "Clients"))["level"], "no")
        mine = os.path.join(cs, "Dropbox", "Own Film")
        self.assertEqual((check(mine)["level"], check(mine, mine=True)["level"]), ("ask", "note"))   # only if it is yours alone
        self.assertEqual(check(os.path.join(cs, "Dropbox"))["level"], "no")                          # a whole Dropbox
        self.reda.adopt(self.acme)
        self.assertEqual(check(os.path.join(self.acme, "Footage"))["level"], "no")                   # inside a project
        lib = lambda p: setup.check_library(self.reda, p)                  # noqa: E731
        self.assertEqual((lib(os.path.join(self.root, "Ordna Library"))["level"], lib(self.home)["level"]), ("ok", "no"))
        inside = lib(os.path.join(self.downloads, "Filed"))
        self.assertEqual((inside["level"], inside["message"].split(",")[0]), ("no", "That is inside %s" % self.downloads))
        self.assertEqual(lib(os.path.join(self.acme, "Ordna"))["level"], "no")                        # inside a project
        self.assertEqual(lib(os.path.join(cs, "Dropbox-Acme Studio", "Ordna"))["level"], "warn")      # where a team is
        self.assertEqual(lib(os.path.join(cs, "Dropbox", "Ordna"))["level"], "note")                  # your own: it uploads
        self.assertEqual(lib(os.path.join(self.home, "Library", "Mobile Documents", "com~apple~CloudDocs", "Ordna"))["level"], "note")
        self.assertEqual(lib("/Volumes/Not Here/Ordna")["level"], "no")


class Moves(Case):
    def test_nothing_is_overwritten_and_a_bad_copy_never_costs_the_original(self):
        from reda import mover
        a, b = touch(os.path.join(self.root, "m", "a.txt"), b"mine"), os.path.join(self.root, "m", "there", "a.txt")
        mover.move(a, b)
        self.assertEqual((os.path.exists(a), open(b, "rb").read()), (False, b"mine"))
        touch(a, b"new")
        with self.assertRaises(FileExistsError):
            mover.move(a, b)
        other = touch(os.path.join(self.root, "m", "theirs.txt"), b"theirs")
        with self.assertRaises(FileExistsError):           # even when it appears after Ordna looked
            mover._rename_new(a, other)
        self.assertEqual((open(a, "rb").read(), open(b, "rb").read(), open(other, "rb").read()), (b"new", b"mine", b"theirs"))
        if not os.path.isdir("/dev/shm"):
            return
        far = os.path.join("/dev/shm", "reda-test-%d" % os.getpid())      # another disk
        os.makedirs(far, exist_ok=True)
        try:
            big = touch(os.path.join(self.root, "m", "big.bin"), os.urandom(700_000))
            mover.move(big, os.path.join(far, "big.bin"))
            self.assertEqual((os.path.exists(big), os.path.getsize(os.path.join(far, "big.bin"))), (False, 700_000))
            touch(big, b"z" * 4096)
            with mock.patch.object(mover, "_same", return_value=False):       # the copy came out wrong
                with self.assertRaises(OSError):
                    mover.move(big, os.path.join(far, "bad.bin"))
            self.assertEqual((os.path.exists(big), sorted(os.listdir(far))), (True, ["big.bin"]))
            with mock.patch.object(mover.shutil, "disk_usage", return_value=mock.Mock(free=10)):
                with self.assertRaises(OSError) as full:
                    mover.move(big, os.path.join(far, "nospace.bin"))
            self.assertEqual((full.exception.strerror, os.path.exists(big)), ("not enough room on the disk it would go to", True))
        finally:
            shutil.rmtree(far, ignore_errors=True)

    def test_a_move_cut_short_is_put_right_at_the_next_start(self):
        from reda.engine import Reda
        self.reda.create_project("Nordlys")
        moved = touch(os.path.join(self.lib, "Nordlys", "Images", "poster.jpg"), b"picture")       # moved, never written down
        self.reda.db.insert("intents", {"src": os.path.join(self.downloads, "poster.jpg"), "dst": moved, "ts": time.time()})
        orig = touch(os.path.join(self.downloads, "clip.mov"), b"clip" * 100)                      # copied, original still there
        copy = touch(os.path.join(self.lib, "Nordlys", "Video", "clip.mov"), b"clip" * 100)
        self.reda.db.insert("intents", {"src": orig, "dst": copy, "ts": time.time()})
        self.reda.close()
        self.reda = Reda(self.reda.cfg)
        self.assertEqual((self.reda.recovered, sorted(os.listdir(self.downloads))), (2, ["clip.mov", "poster.jpg"]))
        self.assertFalse(os.path.exists(moved) or os.path.exists(copy))
        self.assertEqual(self.reda.db.all("SELECT * FROM intents"), [])
        # an ordinary move leaves nothing to put right
        self.reda.cfg.data["onboarded"] = True
        self.w = self.watcher()
        done = self.come(self.copy_as("Nordlys still.jpg"))
        self.assertEqual((done[0].action, self.reda.db.all("SELECT * FROM intents")), ("file", []))

    def test_when_the_librarys_drive_is_away_files_wait(self):
        from reda import places
        self.reda.create_project("Nordlys")
        with mock.patch.object(places, "connected", return_value=False):
            done = self.come(self.copy_as("Nordlys poster.jpg"))
        self.assertEqual((done[0].action, done[0].waiting, done[0].reason.split(" (")[0]),
                         ("leave", True, "The library's drive is not connected"))
        self.assertEqual(self.in_downloads(), ["Nordlys poster.jpg"])
        self.w.reachable[0] = False                        # it was away; now it is back
        self.w.last_reach = self.w.last_look = 0.0
        moved = self.pump(self.w)
        self.assertEqual([d.project_name for d in moved], ["Nordlys"])

    def test_files_still_in_the_cloud_and_links_into_it_are_left_alone(self):
        from reda import places
        self.reda.create_project("Nordlys")
        touch(os.path.join(self.incoming, "Nordlys budget.gsheet"), b'{"doc_id": "abc"}')
        self.copy_as("Nordlys far away.jpg")
        real = places.cloud_only
        with mock.patch.object(places, "cloud_only", lambda p: p.endswith("far away.jpg") or real(p)):
            done = self.come("Nordlys budget.gsheet", "Nordlys far away.jpg", self.copy_as("Nordlys here.jpg"))
            self.assertEqual([d.name for d in done], ["Nordlys here.jpg"])
            self.assertEqual(self.in_downloads(), ["Nordlys budget.gsheet", "Nordlys far away.jpg"])
        self.assertEqual([d.name for d in self.pump(self.w)], ["Nordlys far away.jpg"])       # downloaded now: filed


class HowCareful(Case):
    def test_it_files_what_it_is_sure_of_and_asks_about_its_guesses(self):
        harbor = self.reda.create_project("Harbor Film", code="HF", template="film")
        done = {d.name: d for d in self.come(self.copy_as("Harbor Film poster.jpg"), self.copy_as("harbor sketch.jpg"))}
        sure, guess = done["Harbor Film poster.jpg"], done["harbor sketch.jpg"]
        self.assertEqual((sure.action, sure.reason), ("file", "its name mentions Harbor Film"))
        self.assertEqual((guess.action, guess.held, guess.reason), (
            "leave", True, "Probably for Harbor Film. Ordna is not sure enough to move it by itself."))
        self.assertEqual(self.in_downloads(), ["harbor sketch.jpg"])
        row = self.waiting()[0]
        hint = json.loads(row["hints"])[0]
        self.assertEqual((row["shown"], row["cluster"].split("|")[0], hint["ready"], hint["to"], hint["why"]),
                         (1, "to:%d:06_Graphics" % harbor["id"], True, "06_Graphics",
                          "its name has “harbor” in it, like Harbor Film"))
        self.assertEqual(self.reda.reconsider(), [])                       # looking again does not move it either
        moved = self.reda.approve_ready()                                  # your yes does
        self.assertEqual([(d.action, d.project_name, d.reason, d.guess) for d in moved], [
            ("file", "Harbor Film", "its name has “harbor” in it, like Harbor Film, and you said yes", False)])
        self.assertEqual((self.in_downloads(), self.waiting()), ([], []))
        self.reda.undo_batch(self.reda.db.one("SELECT id FROM batches ORDER BY ts DESC")["id"])
        self.assertEqual(self.in_downloads(), ["harbor sketch.jpg"])       # and it can be taken back

    def test_asked_to_show_everything_first_it_moves_nothing_by_itself(self):
        self.reda.cfg.set("autonomy", "ask")
        self.reda.create_project("Harbor Film", code="HARBOR", template="film")
        nordlys = self.reda.create_project("Nordlys")
        names = [self.copy_as("Harbor Film poster.jpg"), self.copy_as("Nordlys_one.jpg"), self.copy_as("Nordlys_two.jpg")]
        done = self.come(*names)
        self.assertEqual([(d.action, d.held) for d in done], [("leave", True)] * 3)
        self.assertEqual((self.in_downloads(), self.files()), (sorted(names), []))
        rows = self.waiting()
        self.assertEqual(len({r["cluster"] for r in rows}), 2)             # one question per place they would go
        self.assertEqual(rows[1]["reason"], "Ready for Nordlys. Waiting for your yes.")
        mine = [r["cluster"] for r in rows if r["cluster"].startswith("to:%d:" % nordlys["id"])]
        moved = self.reda.approve_ready(mine[:1])                          # yes to one group only
        self.assertEqual(sorted(d.name for d in moved), ["Nordlys_one.jpg", "Nordlys_two.jpg"])
        self.assertEqual(self.in_downloads(), ["Harbor Film poster.jpg"])
        self.reda.cfg.set("autonomy", "guess")                             # trusted more: what waited goes
        self.reda.stale = True
        self.assertEqual([d.project_name for d in self.reda.reconsider()], ["Harbor Film"])

    def test_a_group_can_go_somewhere_else_than_reda_proposed(self):
        self.reda.cfg.set("autonomy", "ask")
        self.reda.create_project("Harbor Film", code="HARBOR", template="film")
        other = self.reda.create_project("Lighthouse")
        self.come(self.copy_as("Harbor Film poster.jpg"))
        moved = self.reda.assign_loose(other["id"], cluster=self.waiting()[0]["cluster"])
        self.assertEqual([(d.project_name, d.reason) for d in moved], [("Lighthouse", "you chose it")])


class UndoRedo(Case):
    def test_undo_puts_the_last_move_back_and_redo_does_it_again(self):
        self.reda.create_project("Harbor Film", template="film", code="HF")
        first = self.come(self.doc("Harbor Film budget.pdf", "Budget. Harbor Film."))
        second = self.come(self.doc("Harbor Film schedule.pdf", "Schedule. Harbor Film."))
        self.assertEqual([d.action for d in first + second], ["file", "file"])
        where = {r["name"]: r["path"] for r in self.reda.db.all("SELECT name, path FROM files WHERE status='filed'")}
        self.assertEqual((self.reda.undo_redo_state()["undo"]["count"], self.reda.undo_redo_state()["redo"]), (1, None))
        self.assertEqual(self.reda.undo_last()["restored"], 1)                 # the later one first
        self.assertEqual(self.in_downloads(), ["Harbor Film schedule.pdf"])
        self.assertEqual(self.reda.undo_last()["restored"], 1)
        self.assertEqual(self.in_downloads(), ["Harbor Film budget.pdf", "Harbor Film schedule.pdf"])
        self.assertEqual(self.reda.undo_redo_state()["redo"], {"count": 1})
        self.assertEqual(self.reda.redo_last(), {"moved": 1})                  # redo goes the other way: budget first
        self.assertEqual(self.in_downloads(), ["Harbor Film schedule.pdf"])
        self.assertTrue(os.path.isfile(where["Harbor Film budget.pdf"]))
        row = self.reda.db.one("SELECT status, path FROM files WHERE name='Harbor Film budget.pdf'")
        self.assertEqual((row["status"], row["path"]), ("filed", where["Harbor Film budget.pdf"]))
        self.assertEqual(self.reda.redo_last(), {"moved": 1})
        self.assertEqual(self.in_downloads(), [])
        with self.assertRaises(ValueError):
            self.reda.redo_last()
        self.assertEqual(self.reda.undo_last()["restored"], 1)                 # and it can all be undone again

    def test_a_new_move_ends_redo_and_redo_never_overwrites(self):
        self.reda.create_project("Harbor Film", template="film", code="HF")
        self.come(self.doc("Harbor Film budget.pdf", "Budget. Harbor Film."))
        filed = self.reda.db.one("SELECT path FROM files WHERE status='filed'")["path"]
        self.reda.undo_last()
        os.makedirs(os.path.dirname(filed), exist_ok=True)
        with open(filed, "w") as fh:                                           # someone put a file there meanwhile
            fh.write("theirs")
        self.assertEqual(self.reda.redo_last(), {"moved": 1})
        with open(filed) as fh:
            self.assertEqual(fh.read(), "theirs")
        self.assertEqual(len(os.listdir(os.path.dirname(filed))), 2)
        self.reda.undo_last()
        time.sleep(0.02)
        self.come(self.doc("Harbor Film notes.pdf", "Notes. Harbor Film."))    # something new was filed
        self.assertIsNone(self.reda.undo_redo_state()["redo"])
        with self.assertRaises(ValueError):
            self.reda.redo_last()


class TidyUp(Case):
    def test_extra_copies_are_set_aside_and_undo_brings_them_back(self):
        from reda import insights
        a = self.reda.create_project("Harbor Film", template="film", code="HF")
        b = self.reda.create_project("Garden Book", template="general")
        self.come(self.doc("Harbor Film budget.pdf", "Budget. Harbor Film."))
        one = self.reda.db.one("SELECT * FROM files WHERE status='filed'")
        twin = os.path.join(self.reda.cfg.library, "Garden Book", "Documents", "budget copy.pdf")   # the same bytes, filed twice
        os.makedirs(os.path.dirname(twin), exist_ok=True)
        shutil.copy2(one["path"], twin)
        self.reda.db.insert("files", dict({k: one[k] for k in one if k not in ("id", "path", "name", "project_id")},
                                           path=twin, name="budget copy.pdf", project_id=b["id"], added_at=one["added_at"] + 5))
        found = insights.duplicates(self.reda)
        self.assertEqual((found["count"], found["extra"], [f["keep"] for f in found["groups"][0]["files"]]), (1, one["size"], [True, False]))
        done = insights.set_aside_duplicates(self.reda, [found["groups"][0]["sha"]])
        self.assertEqual((done["moved"], os.path.exists(twin), os.path.isfile(one["path"])), (1, False, True))
        aside = os.path.join(self.reda.cfg.library, "Set aside", "Duplicates")
        self.assertEqual([f for _, _, fs in os.walk(aside) for f in fs], ["budget copy.pdf"])
        self.assertEqual(insights.duplicates(self.reda)["count"], 0)
        self.assertEqual(self.reda.undo_last()["restored"], 1)
        self.assertTrue(os.path.isfile(twin))
        self.assertEqual(insights.duplicates(self.reda)["count"], 1)
        self.assertEqual(a["name"], "Harbor Film")

    def test_copies_in_your_own_folders_are_never_set_aside(self):
        from reda import insights
        self.team()
        self.come(self.doc("Acme Spot storyboard.pdf"))
        self.reda.approve_ready(sorted({r["cluster"] for r in self.waiting()}))
        one = self.reda.db.one("SELECT * FROM files WHERE status='filed'")
        other = os.path.join(self.acme, "Docs", "storyboard again.pdf")
        shutil.copy2(one["path"], other)
        self.reda.db.insert("files", dict({k: one[k] for k in one if k not in ("id", "path", "name")}, path=other, name="storyboard again.pdf"))
        group = insights.duplicates(self.reda)["groups"][0]
        self.assertEqual((group["can"], [f["movable"] for f in group["files"]]), (0, [False, False]))
        with self.assertRaises(ValueError):
            insights.set_aside_duplicates(self.reda, [group["sha"]])
        self.assertTrue(os.path.isfile(other))

    def test_big_untouched_files_versions_and_the_week(self):
        from reda import insights
        big = os.path.join(self.downloads, "old render.mov")
        patch = mock.patch.object(insights, "BIG", 4000)
        patch.start()
        self.addCleanup(patch.stop)
        with open(big, "wb") as fh:
            fh.write(os.urandom(6000))
        long_ago = time.time() - 300 * 86400
        os.utime(big, (long_ago, long_ago))
        dmg = os.path.join(self.downloads, "Some App.dmg")
        with open(dmg, "wb") as fh:
            fh.write(b"x" * 100)
        os.utime(dmg, (time.time() - 30 * 86400, time.time() - 30 * 86400))
        self.reda.create_project("Harbor Film", template="film", code="HF")
        self.come(self.doc("Harbor Film script v1.pdf", "First."), self.doc("Harbor Film script v2.pdf", "Second."),
                  self.doc("Harbor Film script final.pdf", "Third."))
        old = insights.forgotten(self.reda)
        self.assertEqual([i["name"] for i in old["items"]], ["old render.mov", "Some App.dmg"])
        v = insights.versions(self.reda)
        self.assertEqual((len(v), len(v[0]["files"]), v[0]["base"]), (1, 3, "harbor film script.pdf"))
        w = insights.week(self.reda)
        self.assertEqual((w["filed"], w["forgotten"]["count"], w["projects"]), (3, 2, [{"name": "Harbor Film", "count": 3}]))
        system = os.path.join(os.environ.get("SystemRoot", "C:\\Windows"), "System32", "drivers", "etc", "hosts") \
            if os.name == "nt" else "/etc/hosts"
        done = insights.set_aside_paths(self.reda, [big, system])                            # only what the list offered
        self.assertEqual((done["moved"], os.path.exists(big), os.path.exists(system)), (1, False, True))
        self.assertEqual(self.reda.undo_last()["restored"], 1)
        self.assertTrue(os.path.isfile(big))

    def test_files_dropped_on_the_icon_are_filed_by_the_same_rules(self):
        self.reda.create_project("Harbor Film", template="film", code="HF")
        app = Setup.app(self)
        elsewhere = os.path.join(self.root, "Elsewhere")
        os.makedirs(elsewhere)
        sure = shutil.copy2(os.path.join(self.incoming, self.doc("Harbor Film budget.pdf", "Budget. Harbor Film.")), elsewhere)
        unknown = os.path.join(elsewhere, "holiday.txt")
        with open(unknown, "w") as fh:
            fh.write("Nothing to do with any project. " * 5)
        out = app.post("/api/arrive", {"paths": [sure, unknown, os.path.join(elsewhere, "missing.pdf")]})
        self.assertEqual((out["filed"], out["projects"], os.path.exists(sure), os.path.exists(unknown)), (1, ["Harbor Film"], False, True))
        self.assertEqual(self.reda.undo_last()["restored"], 1)
        self.assertTrue(os.path.isfile(sure))


class Activity(Case):
    def test_everything_ordna_does_is_in_the_log(self):
        self.reda.create_project("Harbor Film", template="film", code="HF")
        self.come(self.doc("Harbor Film budget.pdf", "Budget. Harbor Film."), self.copy_as("mystery clip.mov"))
        app = Setup.app(self)
        auto = app.state(-1)["last_auto"]
        self.assertEqual((auto["name"], auto["project"]), ("Harbor Film budget.pdf", "Harbor Film"))
        self.reda.trash(loose_ids=[self.waiting()[0]["id"]])
        self.reda.undo_file(auto["file_id"])
        log = app.activity()
        moves = [(r["verb"], r["name"], r["who"], r["back"]) for r in log["rows"] if r["kind"] == "move"]
        self.assertEqual(sorted(moves), [("Filed by Ordna", "Harbor Film budget.pdf", "auto", True), ("Moved to the Trash", "mystery clip.mov", "you", False)])
        filed = next(r for r in log["rows"] if r["name"] == "Harbor Film budget.pdf")
        self.assertEqual((filed["from"].endswith("Downloads"), "Harbor Film" in filed["to"], bool(filed["why"]), filed["can_undo"]), (True, True, True, False))
        self.assertTrue(any(r["kind"] == "note" and r["verb"] == "Put back" for r in log["rows"]))
        self.assertEqual((log["today"], app.state(-1)["last_auto"]), ({"auto": 0, "you": 1}, None))


class Delete(Case):
    def test_delete_goes_to_the_trash_and_undo_brings_it_back(self):
        self.reda.create_project("Harbor Film", template="film", code="HF")
        self.come(self.doc("Harbor Film budget.pdf", "Budget. Harbor Film."), self.copy_as("mystery clip.mov"))
        filed = self.reda.db.one("SELECT * FROM files WHERE status='filed'")
        loose = self.waiting()[0]
        out = self.reda.trash(file_ids=[filed["id"]], loose_ids=[loose["id"]])
        trash = os.path.join(self.home, ".Trash")
        self.assertEqual((out["moved"], sorted(os.listdir(trash)), os.path.exists(filed["path"]), self.in_downloads()),
                         (2, ["Harbor Film budget.pdf", "mystery clip.mov"], False, []))
        self.assertEqual((self.reda.db.file(filed["id"])["status"], self.waiting()), ("trashed", []))
        self.assertEqual(self.reda.undo_redo_state()["undo"]["count"], 2)
        self.assertEqual(self.reda.undo_last()["restored"], 2)
        self.assertEqual((os.listdir(trash), os.path.isfile(filed["path"]), self.in_downloads()), ([], True, ["mystery clip.mov"]))
        self.assertEqual(self.reda.db.file(filed["id"])["status"], "filed")
        self.assertEqual(self.reda.redo_last(), {"moved": 2})                  # and redo deletes again
        self.assertEqual(sorted(os.listdir(trash)), ["Harbor Film budget.pdf", "mystery clip.mov"])

    def test_a_file_other_people_see_is_only_deleted_when_you_say_so_twice(self):
        self.team()
        self.come(self.doc("Acme Spot storyboard.pdf"))
        self.reda.approve_ready(sorted({r["cluster"] for r in self.waiting()}))
        row = self.reda.db.one("SELECT * FROM files WHERE status='filed'")
        with self.assertRaises(ValueError) as said:
            self.reda.trash(file_ids=[row["id"]])
        self.assertIn("Other people see", str(said.exception))
        self.assertTrue(os.path.isfile(row["path"]))
        self.assertEqual(self.reda.trash(file_ids=[row["id"]], shared_ok=True)["moved"], 1)
        self.assertFalse(os.path.exists(row["path"]))

    def test_the_server_only_deletes_what_ordna_listed(self):
        app = Setup.app(self)
        precious = os.path.join(self.root, "precious.txt")
        with open(precious, "w") as fh:
            fh.write("keep")
        with self.assertRaises(Exception):
            app.post("/api/trash", {"paths": [precious]})
        self.assertTrue(os.path.isfile(precious))


class SharedFolders(Case):
    def test_nothing_goes_where_other_people_work_without_a_yes(self):
        p = self.team()
        self.assertEqual((p["share"], self.reda.care_level(p)), ("team", "ask"))
        done = self.come(self.doc("Acme Spot storyboard.pdf"))
        self.assertEqual((done[0].action, done[0].held, done[0].shared, done[0].reason), (
            "leave", True, True, "Ready for Acme Spot. Waiting for your yes. Other people see that folder."))
        self.assertEqual((self.in_downloads(), sorted(os.listdir(os.path.join(self.acme, "Docs")))),
                         (["Acme Spot storyboard.pdf"], ["brief.pdf", "budget.pdf"]))
        hint = json.loads(self.waiting()[0]["hints"])[0]
        self.assertEqual((hint["to"], hint["shared"], hint["sure"], hint["new"]), ("Docs", True, True, False))
        self.assertEqual(self.reda.approve_ready(), [])                    # a blanket yes never reaches a shared folder
        moved = self.reda.approve_ready([self.waiting()[0]["cluster"]])
        self.assertEqual([os.path.relpath(d.dest, self.acme) for d in moved], [os.path.join("Docs", "Acme Spot storyboard.pdf")])
        self.assertEqual(moved[0].reason, "its name mentions Acme Spot, and you said yes")
        # Ordna's own notes stay out of the shared folder
        self.assertEqual(sorted(os.listdir(self.acme)), ["Docs", "Footage"])

    def test_trusted_with_a_shared_folder_it_still_makes_no_new_folders_there(self):
        p = self.team(filing="sure")
        self.assertEqual(self.reda.care_level(self.reda.db.project(p["id"])), "sure")
        shutil.copyfile(base.MADE["lut"], os.path.join(self.incoming, "Acme Spot titles.otf"))
        done = {d.name: d for d in self.come(self.doc("Acme Spot storyboard.pdf"), "Acme Spot titles.otf")}
        self.assertEqual(done["Acme Spot storyboard.pdf"].action, "file")                  # sure, and a folder for it exists
        self.assertEqual((done["Acme Spot titles.otf"].held, done["Acme Spot titles.otf"].reason.split(".")[0]),
                         (True, "Acme Spot has no folder for files like this yet"))
        self.assertFalse(os.path.exists(os.path.join(self.acme, "New from Ordna")))
        self.assertTrue(json.loads(next(r for r in self.waiting() if r["name"].endswith(".otf"))["hints"])[0]["new"])
        # you say exactly where, and Ordna remembers it
        design = os.path.join(self.acme, "Design")
        os.makedirs(design)
        font = next(r for r in self.waiting() if r["name"].endswith(".otf"))
        with self.assertRaises(ValueError):
            self.reda.assign_loose(p["id"], ids=[font["id"]], folder=self.downloads)       # only inside the project
        moved = self.reda.assign_loose(p["id"], ids=[font["id"]], folder=design)
        self.assertEqual((os.path.relpath(moved[0].dest, self.acme), moved[0].note),
                         (os.path.join("Design", "Acme Spot titles.otf"), "the folder you chose"))
        with open(base.MADE["lut"], "rb") as a, open(os.path.join(self.incoming, "Acme Spot captions.otf"), "wb") as b:
            b.write(a.read() + b"another font")
        again = self.come("Acme Spot captions.otf")
        self.assertEqual((os.path.relpath(again[0].dest, self.acme), again[0].note),
                         (os.path.join("Design", "Acme Spot captions.otf"), "where you put files like it"))

    def test_a_file_someone_changed_is_not_taken_back_out(self):
        self.team()
        self.come(self.doc("Acme Spot storyboard.pdf"), self.doc("Acme Spot schedule.pdf", "Shooting days."))
        moved = self.reda.approve_ready(sorted({r["cluster"] for r in self.waiting()}))
        batch = self.reda.db.one("SELECT id FROM batches ORDER BY ts DESC")["id"]
        with open(os.path.join(self.acme, "Docs", "Acme Spot schedule.pdf"), "ab") as fh:
            fh.write(b"a colleague's note")                                # someone worked on it
        res = self.reda.undo_batch(batch)
        self.assertEqual((res["restored"], len(moved)), (1, 2))
        self.assertEqual((self.in_downloads(), sorted(os.listdir(os.path.join(self.acme, "Docs")))),
                         (["Acme Spot storyboard.pdf"], ["Acme Spot schedule.pdf", "brief.pdf", "budget.pdf"]))

    def test_a_folder_that_is_yours_alone_is_filed_into_like_any_other(self):
        from reda import homes
        touch(os.path.join(self.solo, "Docs", "treatment.txt"), b"A treatment.")       # it has a place for papers
        touch(os.path.join(self.solo, "Docs", "budget.txt"), b"A budget.")
        p = self.reda.adopt(self.solo, share="private")
        homes.learn(self.reda, p["id"])
        self.assertEqual((p["share"], self.reda.care_level(p)), ("private", "sure"))
        touch(os.path.join(self.incoming, "Own Film outline.txt"), b"An outline.")
        done = self.come("Own Film outline.txt")
        self.assertEqual((done[0].action, done[0].shared), ("file", False))
        self.reda.update_project(p["id"], share="team")                    # it turns out others see it
        touch(os.path.join(self.incoming, "Own Film outline 2.txt"), b"Another outline.")
        self.assertTrue(self.come("Own Film outline 2.txt")[0].held)

    def test_a_rescue_leaves_shared_folders_out_unless_you_include_them(self):
        from reda import rescue
        self.team(filing="sure")
        self.reda.create_project("Nordlys")
        for name in (self.doc("Acme Spot storyboard.pdf"), self.copy_as("Nordlys poster.jpg")):
            shutil.copy2(os.path.join(self.incoming, name), os.path.join(self.downloads, name))
            os.utime(os.path.join(self.downloads, name), (time.time() - 7200,) * 2)

        def plan(real=False, **more):
            opts = rescue.Options(min_age_minutes=1, scope="projects", **more)
            assets, _ = rescue.scan(self.reda, opts)
            return rescue.run(self.reda, assets, opts, real=real)
        first = plan()
        self.assertEqual([g["name"] for g in first["groups"]], ["Nordlys"])
        self.assertEqual(first["shared_held"], {"files": 1, "size": os.path.getsize(os.path.join(self.downloads, "Acme Spot storyboard.pdf")),
                                                "projects": ["Acme Spot"]})
        with_them = plan(shared=True)
        self.assertEqual(sorted((g["name"], g["shared"]) for g in with_them["groups"]), [("Acme Spot", True), ("Nordlys", False)])
        self.assertEqual((with_them["shared_moved"], self.in_downloads()), (1, ["Acme Spot storyboard.pdf", "Nordlys poster.jpg"]))
        plan(real=True)
        self.assertEqual(self.in_downloads(), ["Acme Spot storyboard.pdf"])        # the shared one stays unless included


class Setup(Case):
    def app(self):
        from reda.server import App
        self.reda.cfg.data["port"] = 7450
        app = App(self.reda, watch=False)
        app.start()
        self.addCleanup(app.stop)
        return app

    def test_before_the_setup_reda_looks_at_nothing(self):
        self.reda.cfg.set("onboarded", False)
        self.reda.create_project("Nordlys")
        from reda.watcher import Watcher
        w = Watcher(self.reda)
        self.arrive(self.copy_as("Nordlys poster.jpg"))
        self.assertEqual((self.pump(w), self.in_downloads(), w.seen), ([], ["Nordlys poster.jpg"], {}))

    def test_a_desktop_kept_in_icloud_can_still_be_tidied(self):
        from reda import setup
        desk = os.path.join(self.home, "Desktop")
        drive = os.path.join(self.home, "Library", "Mobile Documents", "com~apple~CloudDocs")
        self.assertEqual(setup.check_watch(self.reda, desk)["level"], "ok")
        os.symlink(desk, os.path.join(drive, "Desktop"))                   # Desktop & Documents in iCloud
        kept = setup.check_watch(self.reda, desk)
        self.assertEqual((kept["level"], kept["message"].split(".")[0]), ("note", "Your Desktop folder is kept in iCloud, so it is on all your Apple devices"))
        self.assertEqual(setup.check_watch(self.reda, drive)["level"], "no")               # the whole of iCloud Drive is not one folder

    def test_projects_from_before_learn_who_sees_them(self):
        from reda.engine import Reda
        local = os.path.join(self.root, "Own Job")
        touch(os.path.join(local, "Own Job.prproj"))
        ids = [self.reda.adopt(path, template="film")["id"] for path in (self.acme, local, self.solo)]
        self.reda.db.run("UPDATE projects SET share=''")                   # as an older version left them
        again = Reda(self.reda.cfg)
        self.addCleanup(again.close)
        self.assertEqual([again.db.project(i)["share"] for i in ids], ["team", "private", "team"])
        self.assertEqual(again.care_level(again.db.project(ids[2])), "ask")                # unknown counts as shared until you say
        again.update_project(ids[2], share="private")
        self.assertEqual(Reda(self.reda.cfg).db.project(ids[2])["share"], "private")      # and your word is kept

    def test_the_setup_can_be_asked_for_again_and_left_alone(self):
        app = self.app()
        self.assertEqual(app.state(-1)["setup"], "")
        app.post("/api/setup/again", {})
        self.assertEqual((app.state(-1)["setup"], self.reda.cfg.get("onboarded")), ("again", True))
        before = dict(self.reda.cfg.data)
        app.post("/api/setup", {"keep": True})
        after = dict(self.reda.cfg.data)
        self.assertEqual((app.state(-1)["setup"], {k for k in after if after[k] != before.get(k)}), ("", {"setup"}))
        self.reda.cfg.set("setup", 0)                                      # an older version's settings
        self.assertEqual(app.state(-1)["setup"], "upgrade")
        from reda import doctor
        checks = {c["name"]: c for c in doctor.report(self.reda)["checks"]}
        self.assertEqual((checks["Folders other people see"]["ok"], checks["Resolve script installed"]["level"]), (True, "note"))

    def test_the_survey_reads_the_mac_without_opening_anything(self):
        from reda import setup
        self.reda.cfg.set("onboarded", False)
        os.makedirs(os.path.join(self.home, "Downloads"))
        touch(os.path.join(self.home, "Downloads", "a.pdf"))
        touch(os.path.join(self.home, "Downloads", ".hidden"))
        touch(os.path.join(self.home, "Downloads", "half.crdownload"))
        self.reda.cfg.data["watch"] = [{"path": os.path.join(self.home, "Downloads"), "delay_minutes": 0},
                                       {"path": os.path.join(self.home, "Desktop"), "delay_minutes": 60}]
        with mock.patch.object(os, "scandir", side_effect=AssertionError("looked inside a folder")):
            s = setup.survey(self.reda)
        self.assertEqual((s["mode"], [(f["name"], f["on"], f["level"], f["delay_minutes"]) for f in s["folders"]]),
                         ("first", [("Downloads", True, "ok", 0.0), ("Desktop", True, "ok", 60.0)]))
        self.assertEqual([(c["label"], c["account"]) for c in s["cloud"]],
                         [("Dropbox", ""), ("Dropbox", "Acme Studio"), ("Google Drive", "me@example.com"), ("iCloud Drive", "")])
        self.assertEqual((s["library"]["path"], s["library"]["level"], s["autonomy"]),
                         (os.path.join(self.home, "Ordna Library"), "ok", "sure"))
        seen = setup.look(self.reda, os.path.join(self.home, "Downloads"))            # the button that says so
        self.assertEqual((seen["readable"], seen["files"]), (True, 1))
        with mock.patch.object(os, "scandir", side_effect=PermissionError(1, "Operation not permitted")):
            self.assertEqual(setup.look(self.reda, os.path.join(self.home, "Downloads"))["readable"], False)

    def test_the_setup_notes_your_choices_and_moves_nothing(self):
        self.reda.cfg.set("onboarded", False)
        self.reda.cfg.set("setup", 0)
        app = self.app()
        self.assertEqual(app.state(-1)["setup"], "first")
        self.fill()
        before = (sorted(os.listdir(self.downloads)), sorted(os.listdir(self.desktop)))
        with self.assertRaises(ValueError) as said:
            app.post("/api/setup", {"library": os.path.join(self.downloads, "Ordna")})
        self.assertTrue(str(said.exception).startswith("That is inside"))
        shared = os.path.join(self.home, "Library", "CloudStorage", "GoogleDrive-me@example.com", "Shared drives", "Studio", "Job")
        done = app.post("/api/setup", {
            "library": os.path.join(self.root, "My Library"), "autonomy": "ask",
            "watch": [{"path": self.downloads, "delay_minutes": 0}, {"path": self.desktop, "delay_minutes": 60},
                      {"path": shared, "delay_minutes": 0}],
            "projects": [{"path": self.acme, "kind": "film"}, {"path": self.solo, "share": "private"},
                         {"path": self.downloads}],
            "project": "Harbor Film", "template": "film", "tidy": False, "notifications": True})
        self.assertEqual(len(done["problems"]), 2)                         # the shared folder to tidy; Downloads as a project
        self.assertIn("Ordna does not tidy shared folders", done["problems"][0])
        cfg = self.reda.cfg
        self.assertEqual((cfg.get("onboarded"), cfg.get("setup"), cfg.get("autonomy"), cfg.get("general_sweep_days"),
                          [w["path"] for w in cfg.watch_folders()], cfg.library),
                         (True, 1, "ask", 0, [self.downloads, self.desktop], os.path.join(self.root, "My Library")))
        got = {p["name"]: (p["home"], p["share"]) for p in self.reda.db.projects()}
        self.assertEqual(got, {"Acme Spot": (1, "team"), "Own Film": (1, "private"), "Harbor Film": (0, "")})
        state = None
        for _ in range(300):
            state = app.state(-1)
            if state.get("plan") and not any(p["learning"] for p in state["projects"]):
                break
            time.sleep(0.1)
        self.assertEqual((state["setup"], state["settings"]["autonomy"]), ("", "ask"))
        self.assertEqual([(p["name"], p["shared"], p["care"]) for p in state["projects"]],
                         [("Acme Spot", True, "ask"), ("Harbor Film", False, "ask"), ("Own Film", False, "ask")])
        self.assertEqual((sorted(os.listdir(self.downloads)), sorted(os.listdir(self.desktop))), before)
        self.assertEqual(self.files(), [])
        # set up before this version: the setup is offered once, and can be left as it is
        self.reda.cfg.set("setup", 0)
        self.assertEqual(app.state(-1)["setup"], "upgrade")
        app.post("/api/setup", {"keep": True})
        self.assertEqual((app.state(-1)["setup"], cfg.get("autonomy")), ("", "ask"))

    def test_ready_groups_reach_the_dashboard_and_take_one_tap(self):
        app = self.app()
        p = self.team()
        self.reda.create_project("Nordlys")
        self.reda.cfg.set("autonomy", "ask")
        self.come(self.doc("Acme Spot storyboard.pdf"), self.copy_as("Nordlys_one.jpg"), self.copy_as("Nordlys_two.jpg"))
        state = app.state(-1)
        self.assertEqual((state["counts"]["ready"], state["counts"]["groups"]), (2, 2))
        ready = {g["ready"]["name"]: g for g in state["waiting"]}
        self.assertEqual((ready["Acme Spot"]["ready"]["to"], ready["Acme Spot"]["ready"]["shared"], ready["Acme Spot"]["count"],
                          ready["Nordlys"]["ready"]["shared"], ready["Nordlys"]["count"]), ("Docs", True, 1, False, 2))
        info = {i["name"]: i for i in app.projects_info()}
        self.assertEqual((info["Acme Spot"]["shared"], info["Acme Spot"]["care"], info["Acme Spot"]["where"]["label"],
                          info["Acme Spot"]["where"]["shared"]), (True, "ask", "Dropbox (Acme Studio)", "likely"))
        done = app.post("/api/loose/approve", {"clusters": [ready["Nordlys"]["cluster"]]})
        self.assertEqual(done, {"moved": 2, "projects": ["Nordlys"]})
        self.assertEqual(app.post("/api/loose/approve", {}), {"moved": 0, "projects": []})      # shared: its own yes
        why = app.reda.explain(loose_id=ready["Acme Spot"]["ids"][0])
        self.assertEqual((why["held"]["name"], why["held"]["to"], why["held"]["new"]), ("Acme Spot", "Docs", False))
        self.assertEqual(app.post("/api/loose/approve", {"clusters": [ready["Acme Spot"]["cluster"]]}),
                         {"moved": 1, "projects": ["Acme Spot"]})
        self.assertEqual((self.in_downloads(), app.state(-1)["counts"]["ready"]), ([], 0))
        app.post("/api/project/update", {"id": p["id"], "share": "private", "filing": "follow"})
        self.assertEqual(self.reda.db.project(p["id"])["share"], "private")
        with self.assertRaises(ValueError):                    # adding a shared folder to tidy is refused in Settings too
            app.post("/api/settings", {"watch": [{"path": self.downloads}, {"path": os.path.join(self.acme, "..")}]})
        self.assertEqual(app.post("/api/setup/check", {"folder": self.acme})["team"], True)


class AskTheOctopus(Case):
    """The octopus answers from Ordna's own journal: what kind of question, which filters, which names."""

    def setUp(self):
        super().setUp()
        from reda.talk import Octopus
        self.reda.create_project("Harbor Film", template="film", code="HF")
        self.come(self.doc("Harbor Film budget.pdf", "Budget. Harbor Film."), self.copy_as("mystery clip.mov"))
        self.come(self.doc("Harbor Film budget v2.pdf", "Budget, second version. Harbor Film."))          # the newer one
        self.octo = Octopus(Setup.app(self))

    def ask(self, q, **kw):
        return self.octo.answer(q, **kw)

    def test_where_a_file_went_whatever_verb_was_used(self):
        a = self.ask("Where did you buy my latest Harbor Film pdf file?")
        self.assertIn("Harbor Film budget v2.pdf is the newest of 2", a["text"])
        self.assertIn("I filed it there on my own", a["text"])
        self.assertEqual(([f["name"] for f in a["files"]], a["files"][0]["can_undo"]), (["Harbor Film budget v2.pdf", "Harbor Film budget.pdf"], True))
        why = self.ask("why?", about=a["about"])                    # "it" is the file of the last answer
        self.assertTrue(why["text"].startswith("I filed Harbor Film budget v2.pdf in ") and " because " in why["text"], why["text"])
        when = self.ask("and when?", about=a["about"])
        self.assertIn("Harbor Film budget v2.pdf was filed today at", when["text"])
        for q in ("var la du min senaste harbor film pdf", "whre is the lastest harbor film pdf", "the budget v2", "budgit v2 pdf"):
            self.assertEqual(self.ask(q)["files"][0]["name"], "Harbor Film budget v2.pdf", q)

    def test_what_waits_what_was_done_and_what_was_deleted(self):
        clip = self.ask("wher is the mystery clip")
        self.assertIn("waiting for you", clip["text"])
        self.assertEqual((clip["files"][0]["loose"], clip["files"][0]["state"]), (self.waiting()[0]["id"], "waiting"))
        self.assertTrue(self.ask("why did you not move the mystery clip", about=None)["text"].startswith("I have not moved mystery clip.mov"))
        self.assertIn("1 group of files wait", self.ask("what is waiting?")["text"])
        self.assertTrue(self.ask("what did you do today")["text"].startswith("Today: I filed 2 files, all on my own. They went to Harbor Film (2)."))
        self.assertTrue(self.ask("vad har du gjort idag?")["text"].startswith("Today: I filed 2 files"))
        self.assertIn("Nothing has been deleted", self.ask("did you delete anything?")["text"])
        self.reda.trash(loose_ids=[self.waiting()[0]["id"]])
        gone = self.ask("did you delete the mystery clip?")
        self.assertTrue(gone["text"].startswith("Yes. ") and "Trash" in gone["text"], gone["text"])
        self.assertEqual((gone["files"][0]["id"], gone["files"][0]["loose"]), (None, None))      # nothing to show or put back from a row
        self.assertIn("1 file was deleted", self.ask("what did you delete")["text"])
        self.assertIn("I have filed 2 files in Harbor Film: 2 documents", self.ask("what is in Harbor Film")["text"])
        self.assertIn("I know of 2 PDF files", self.ask("how many pdfs do I have")["text"])
        self.assertTrue(self.ask("which projects do I have")["text"].startswith("You have 1 project: Harbor Film (2)"))
        self.assertIn("awake and watching", self.ask("are you working?")["text"])

    def test_orders_small_talk_and_what_it_does_not_know(self):
        self.assertEqual((self.ask("undo"), self.ask("pause"), self.ask("ångra")), ({"do": "undo"}, {"do": "pause"}, {"do": "undo"}))
        self.assertNotIn("do", self.ask("did you undo anything?"))                   # a question is not an order
        self.assertIn("no language model", self.ask("are you an AI?")["text"])
        self.assertIn("never delete on my own", self.ask("is it safe?")["text"])
        lost = self.ask("where is my tax return")
        self.assertIn("named “tax return” and found none", lost["text"])
        self.assertNotIn("files", lost)
        near = self.ask("the harbor film budget moodboard")
        self.assertIn("Nothing I know has “moodboard” in its name", near["text"])
        self.assertTrue(self.ask("the harbor film budget presentation")["text"].startswith("No presentation matches, so I went by the name. 2 files match"))
        self.assertEqual(self.ask("???")["text"][:6], "Ask me")
        self.assertIn("text", self.ask("x" * 400))

    def test_a_set_of_files_said_the_way_people_say_it(self):
        """ "The videos I just downloaded" is a set of files, in Swedish too, and a word built with "fil" is read by its first half."""
        self.come(self.copy_as("old drone shot.mov"), self.copy_as("holiday beach.jpg"))
        self.reda.db.run("UPDATE loose SET at=? WHERE name IN ('old drone shot.mov', 'holiday beach.jpg', 'mystery clip.mov')", (time.time() - 9 * 86400,))
        self.come(self.copy_as("IMG_4411.mov"), self.copy_as("IMG_4412.mov"), self.copy_as("IMG_4413.mp4"), self.copy_as("party photo.jpg"))
        new = ["IMG_4411.mov", "IMG_4412.mov", "IMG_4413.mp4"]
        for q in ("Vad är alla nya filmfiler jag precis laddat ner?", "what are all the new video files I just downloaded?", "show me the videos I just downloaded",
                  "mina senaste videor", "vilka filmer har kommit in idag?", "new videos"):
            a = self.ask(q)
            self.assertEqual(sorted(f["name"] for f in a["files"]), new, q)
            self.assertTrue(a["text"].startswith("3 videos ") and "waiting in" in a["text"], (q, a["text"]))
            self.assertEqual(a["act"], {"label": "Answer them on Home", "go": "now"})
        self.assertIn("3 videos arrived today at", self.ask("the videos I just downloaded")["text"])
        self.assertTrue(self.ask("visa alla filmer")["text"].startswith("I know of 5 videos"))             # all of them, the old ones too
        self.assertEqual(self.ask("my latest video")["files"][0]["name"], "IMG_4413.mp4")                    # one, when one is asked for
        self.assertIn(" files arrived today at", self.ask("vad laddade jag ner nyss?")["text"])
        self.assertTrue(self.ask("finns det några ljudfiler?")["text"].startswith("No. I know of no sounds"))
        self.assertTrue(self.ask("har jag några bilder?")["text"].startswith("Yes. 2 pictures"))
        self.assertIn("I know of no spreadsheets", self.ask("mina kalkylark")["text"])
        self.assertIn("I know of no files on the Desktop", self.ask("visa allt på skrivbordet")["text"])
        self.assertNotIn("Did you mean", self.ask("qwerty filmfiler precis")["text"])                        # no far-fetched guesses

    def test_an_order_about_files_is_proposed_and_waits_for_a_yes(self):
        from reda import smart
        self.reda.create_project("Bookkeeping")
        self.come(self.copy_as("IMG_4411.mov"), self.copy_as("IMG_4412.mov"), self.doc("invoice 2291.pdf", "Invoice 2291."))
        a = self.ask("flytta alla nya videor till Bookkeeping")
        self.assertEqual((a["text"], a["proposal"]["label"], a["proposal"]["count"]),
                         ("I can move 3 videos to Bookkeeping. Nothing has moved yet.", "Yes, move 3 files to Bookkeeping", 3))
        self.assertEqual(len(self.waiting()), 4)                                                          # nothing has happened
        done = smart.apply(self.octo.app, a["proposal"]["token"])
        self.assertEqual((done["moved"], done["project"], len(self.waiting())), (3, "Bookkeeping", 1))
        self.assertEqual(self.reda.undo_last()["restored"], 3)
        self.assertIn("Where to? Say the project", self.ask("can you move the invoice")["text"])
        listed = self.ask("the videos I just downloaded")
        self.assertEqual(len(listed["files"]), 3)
        gone = self.ask("delete them")                                                                    # "them" is the set of the last answer
        self.assertEqual((gone["proposal"]["label"], gone["text"]), ("Yes, move 3 files to the Trash", "I can move 3 files to the Trash. Undo brings them back. Nothing has moved yet."))
        self.assertEqual(self.ask("did you delete anything?")["text"][:24], "Nothing has been deleted")  # a question is still a question
        self.assertNotIn("proposal", self.ask("why did you move the budget"))
        self.assertEqual(sorted(p["name"] for p in self.reda.db.projects()), ["Bookkeeping", "Harbor Film"])            # and no project was made up
        made = self.ask("put the IMG videos in a new project called “Summer Trip”")
        self.assertEqual((made["text"], made["proposal"]["label"]), ("I can move 2 files to Summer Trip, a new project. Nothing has moved yet.", "Yes, move 2 files to Summer Trip (new project)"))
        self.assertEqual(smart.apply(self.octo.app, made["proposal"]["token"])["new"], True)
        self.assertIn("1 group of files waits on Home", self.ask("sort my downloads")["text"])                # not an order about files: where to do it
        self.assertEqual(self.ask("any big files I can delete?")["act"], {"label": "Open Tidy up", "go": "tidy"})

    def test_a_model_on_this_mac_only_rewords_the_question(self):
        class Brain:
            asked = []

            def reword(self, question, projects, names):
                self.asked.append((question, projects, len(names)))
                return "where is harbor film budget v2" if "money" in question else ""
        self.reda.brain = Brain()
        a = self.ask("that money plan thing for the boat picture, second go")
        self.assertEqual((a["read_as"], a["files"][0]["name"]), ("where is harbor film budget v2", "Harbor Film budget v2.pdf"))
        self.assertEqual(Brain.asked[0][1:], (["Harbor Film"], 3))
        b = self.ask("something about cooking pasta")                          # the model says it is not about files: no answer is made up
        self.assertTrue("read_as" not in b and "found none" in b["text"], b)
        self.ask("where is the mystery clip")
        self.assertEqual(len(Brain.asked), 2)                                   # what the octopus understands by itself never goes to the model


class SmartMode(Case):
    """An online model behind the octopus: it sees names, never contents; it proposes, and only a yes moves anything."""

    def test_it_looks_up_proposes_and_only_a_yes_moves(self):
        from reda import smart, keys
        self.reda.create_project("Harbor Film", template="film", code="HF")
        self.come(self.doc("colobri grade notes.pdf", "SECRET-CONTENT about the look."), self.copy_as("Colobri_teaser.mov"), self.copy_as("mystery clip.mov"))
        app = Setup.app(self)
        self.assertEqual(len(self.waiting()), 3)
        sent = []
        script = [
            {"stop_reason": "tool_use", "content": [{"type": "tool_use", "id": "t1", "name": "find_files", "input": {"words": "colobri", "inside": True}}]},
            {"stop_reason": "tool_use", "content": [{"type": "text", "text": "Found two."}, {"type": "tool_use", "id": "t2", "name": "propose",
                                                     "input": {"action": "move", "project": "Colobri", "keys": "KEYS"}}]},
            {"stop_reason": "end_turn", "content": [{"type": "text", "text": "I found 2 files that carry Colobri in their name. Shall I gather them in a new project?"}]},
        ]

        def post(key, body, timeout=45.0):
            sent.append((key, json.loads(json.dumps(body))))
            step = script[len(sent) - 1]
            if len(sent) == 2:                                   # the model answers with the keys the tool gave it
                found = json.loads(body["messages"][-1]["content"][0]["content"])
                self.assertEqual(sorted(f["name"] for f in found["files"]), ["Colobri_teaser.mov", "colobri grade notes.pdf"])
                step["content"][1]["input"]["keys"] = [f["key"] for f in found["files"]]
            return step
        a = smart.Smart(app, "sk-test", post=post).answer("Can you gather all files that seems to belong to a project called Colobri?",
                                                           history=[{"who": "octo", "text": "Ask me."}, {"who": "you", "text": "hello"}, {"who": "octo", "text": "Hello."}])
        self.assertEqual((a["via"], a["proposal"]["label"], a["proposal"]["count"], len(a["files"])), ("smart", "Yes, move 2 files to Colobri (new project)", 2, 2))
        self.assertIn("Shall I gather them", a["text"])
        self.assertEqual((len(self.waiting()), [p["name"] for p in self.reda.db.projects()]), (3, ["Harbor Film"]))     # nothing has happened
        everything = json.dumps([b for _k, b in sent])
        self.assertNotIn("SECRET-CONTENT", everything)                        # contents never leave
        self.assertEqual((sent[0][0], sent[0][1]["model"], sent[0][1]["messages"][0]), ("sk-test", "claude-haiku-5-5", {"role": "user", "content": "hello"}))
        done = smart.apply(app, a["proposal"]["token"])
        self.assertEqual((done["moved"], done["project"], done["new"]), (2, "Colobri", True))
        self.assertEqual(([r["name"] for r in self.waiting()], sorted(p["name"] for p in self.reda.db.projects())), (["mystery clip.mov"], ["Colobri", "Harbor Film"]))
        with self.assertRaises(ValueError):
            smart.apply(app, a["proposal"]["token"])                          # a yes counts once
        self.assertEqual(self.reda.undo_last()["restored"], 2)                # and it is undone like any other move
        # the switch: off without a key, the key never comes back to the window, and a failing service falls back to the octopus's own reading
        off = app.post("/api/smart", {"enabled": True})                       # no key, and Ordna online was not chosen: it stays off
        self.assertEqual((off["enabled"], off["has_key"], off["model"]), (False, False, "claude-haiku-5-5"))
        self.assertEqual(app.post("/api/smart", {"key": "sk-test-123", "enabled": True})["enabled"], True)
        self.assertNotIn("sk-test-123", json.dumps(app.state(-1)) + open(self.reda.cfg.path).read())
        real = smart._post
        smart._post = lambda key, body, timeout=45.0: (_ for _ in ()).throw(RuntimeError("the key was not accepted"))
        try:
            fallback = app.post("/api/ask", {"q": "where is the mystery clip", "ai": True})
        finally:
            smart._post = real
        self.assertTrue(fallback["text"].startswith("The AI service did not answer: the key was not accepted.") and "mystery clip.mov" in fallback["text"])
        self.assertEqual((app.post("/api/smart", {"forget": True})["has_key"], keys.get(self.reda.cfg)), (False, ""))


class ANewName(Case):
    def test_a_file_with_a_name_no_project_has_is_asked_about_at_once(self):
        self.reda.create_project("Harbor Film", template="film", code="HF")
        fixtures.code_zip(os.path.join(self.incoming, "Fladder-site-1.0.zip"), top="Fladder")
        self.come("Fladder-site-1.0.zip", self.doc("fladder pitch.pdf", "A weekly briefing."), self.doc("invoice 2291.pdf", "Invoice."))
        app = Setup.app(self)
        st = app.state(-1)
        new = [g for g in st["waiting"] if g["maybe_new"]]
        self.assertEqual([(g["maybe_new"], g["count"], sorted(g["names"])) for g in new], [("Fladder", 2, ["Fladder-site-1.0.zip", "fladder pitch.pdf"])])
        self.assertEqual(st["last_ask"]["maybe_new"], "Fladder")
        self.assertNotIn("invoice 2291.pdf", [n for g in st["waiting"] for n in g["names"]])      # an everyday word is not a project
        p = app.post("/api/project/new", {"name": "Fladder"})
        self.assertEqual(app.post("/api/loose/assign", {"project": p["id"], "cluster": new[0]["cluster"]})["moved"], 2)
        self.come(self.doc("Fladder logo v2.pdf", "Logo."))                                       # and the next one goes there by itself
        row = self.reda.db.one("SELECT project_id FROM files WHERE name LIKE '%logo v2%'")
        self.assertEqual((row or {}).get("project_id"), p["id"])


class ThePile(Case):
    def test_everything_that_waits_is_sorted_with_a_yes_per_project(self):
        from reda import pile
        harbor = self.reda.create_project("Harbor Film", template="film", code="HF")
        self.reda.cfg.set("autonomy", "ask")                      # so files Ordna can place wait too
        self.come(self.copy_as("Colobri teaser.mov"), self.doc("colobri_grade.pdf", "Notes."), self.doc("Colobri-notes.pdf", "More."),
                  self.doc("Harbor Film budget.pdf", "Budget."), self.doc("Harbor Film call sheet.pdf", "Call sheet."),
                  self.copy_as("mystery clip.mov"))
        app = Setup.app(self)
        got = pile.proposals(self.reda)
        seen = {g["key"]: (g["name"], g["count"], g["project"]) for g in got["groups"]}
        self.assertEqual(seen, {"new:colobri": ("Colobri", 3, None), "to:%d" % harbor["id"]: ("Harbor Film", 2, harbor["id"])})
        self.assertEqual((got["files"], got["covered"]), (6, 5))
        self.assertEqual(len(self.waiting()), 6)                   # looking moved nothing
        new = next(g for g in got["groups"] if g["key"] == "new:colobri")
        done = app.post("/api/pile/apply", {"key": new["key"], "ids": new["ids"], "name": new["name"]})
        self.assertEqual((done["moved"], done["project"], done["new"], len(done["batches"])), (3, "Colobri", True, 1))
        self.assertEqual(self.reda.undo_batch(done["batches"][0])["restored"], 3)
        # your own word instead of Ordna's: any project, for any of the files
        ids = [r["id"] for r in self.waiting() if "olobri" in r["name"]]
        said = app.post("/api/pile/apply", {"key": "to:%d" % harbor["id"], "ids": ids[:2]})
        self.assertEqual((said["moved"], said["project"], said["new"]), (2, "Harbor Film", False))
        named = app.post("/api/pile/apply", {"key": "new:dolly style", "ids": ids[2:], "name": "Dolly Style"})
        self.assertEqual((named["moved"], named["project"], named["new"]), (1, "Dolly Style", True))
        # what a tool writes about its own settings is never taken for a project
        self.assertEqual(pile.name_words({"name": "clip-creative-upscale-model-astra-resolution-4k.mp4", "source": "", "source_label": ""}), ["clip"] if False else [])
        self.assertEqual(pile.name_words({"name": "hf_2026_tuvstar_castle.mp4", "source": "higgsfield", "source_label": "Higgsfield"}), [])
        app.post("/api/pile/no", {"key": "to:%d" % harbor["id"]})
        self.assertNotIn("to:%d" % harbor["id"], [g["key"] for g in pile.proposals(self.reda)["groups"]])


class RulesInYourOwnWords(Case):
    def test_a_sentence_becomes_a_standing_rule(self):
        from reda.talk import Octopus
        books = self.reda.create_project("Bookkeeping")
        octo = Octopus(Setup.app(self))
        self.assertIn("which project", octo.answer("invoices from Polar should always go to the tax folder")["text"])
        a = octo.answer("Invoices from Polar always go to Bookkeeping")
        self.assertIn("That is a rule now: invoices with “polar” go to Bookkeeping", a["text"])
        self.assertEqual([(r["text"], r["used"]) for r in self.reda.rules.listing()], [("invoices with “polar” go to Bookkeeping", 0)])
        self.assertNotIn("rule now", octo.answer("why do invoices always go to Bookkeeping")["text"])         # a question is not a rule
        self.come(self.doc("Polar 2291.pdf", "Invoice\nInvoice number 2291\nPolar Software Inc\nTotal due 39.00"), self.doc("Stripe 11.pdf", "Invoice\nInvoice number 11\nStripe"))
        row = self.reda.db.one("SELECT project_id, reason FROM files WHERE name LIKE 'Polar%' OR original_name LIKE 'Polar%'")
        self.assertEqual((row["project_id"], row["reason"]), (books["id"], "your rule says so: invoices with “polar” go to Bookkeeping"))
        self.assertEqual((self.in_downloads(), self.reda.rules.listing()[0]["used"]), (["Stripe 11.pdf"], 1))
        self.assertIn("Your rules: invoices with", octo.answer("which are my rules")["text"])
        self.reda.rules.forget(self.reda.rules.listing()[0]["id"])
        self.assertEqual(self.reda.rules.listing(), [])
        self.come(self.doc("Polar 2292.pdf", "Invoice\nInvoice number 2292\nPolar Software Inc"))
        after = self.reda.db.one("SELECT reason FROM files WHERE name LIKE 'Polar 2292%' OR original_name LIKE 'Polar 2292%'")
        self.assertFalse(after and after["reason"].startswith("your rule"))          # the rule is gone; what Ordna learned from the first file may remain


class LearningFromFinder(Case):
    def test_a_file_you_move_into_a_project_yourself_teaches_ordna(self):
        harbor = self.reda.create_project("Harbor Film", template="film", code="HF")
        self.come(self.copy_as("seagull wide.mov"), self.copy_as("mystery clip.mov"))
        ids = {r["name"]: r["id"] for r in self.waiting()}
        os.makedirs(os.path.join(harbor["root"], "Mine"), exist_ok=True)
        shutil.move(os.path.join(self.downloads, "seagull wide.mov"), os.path.join(harbor["root"], "Mine", "seagull wide.mov"))
        os.remove(os.path.join(self.downloads, "mystery clip.mov"))                       # this one you threw away: nothing to learn
        self.reda.moved_by_you(list(ids.values()), wait=True)
        self.assertEqual(self.waiting(), [])
        notes = [e["message"] for e in self.reda.db.all("SELECT message FROM events WHERE type='learn'")]
        self.assertEqual(notes, ["You moved seagull wide.mov to Harbor Film yourself. Ordna learned from it."])
        self.assertEqual(self.reda.db.all("SELECT key, project_id FROM learned"), [{"key": "name:seagull", "project_id": harbor["id"]}])
        self.assertTrue(os.path.exists(os.path.join(harbor["root"], "Mine", "seagull wide.mov")))      # your move is left exactly as you made it


@unittest.skipIf(os.name == "nt", "the text in pictures is read on the Mac only (Apple's Vision); the test tool is a shell script")
class TextInPictures(Case):
    def test_what_a_picture_says_is_read_here_and_used(self):
        from reda import sight
        from reda.analyze import analyze
        fake = os.path.join(self.root, "ocr.sh")
        with open(fake, "w") as fh:
            fh.write("#!/bin/sh\necho 'Fladder weekly briefing'\necho 'Launch plan for December'\n")
        os.chmod(fake, 0o755)
        os.environ["REDA_OCR"] = fake
        self.addCleanup(lambda: os.environ.pop("REDA_OCR", None))
        fladder = self.reda.create_project("Fladder")
        self.copy_as("IMG 2231.jpg")
        a = analyze(os.path.join(self.incoming, "IMG 2231.jpg"))
        self.assertEqual((a.text.splitlines()[0], a.about.get("line", "")[:32]), ("Fladder weekly briefing", "It says: Fladder weekly briefing"))
        self.come("IMG 2231.jpg")
        filed = self.reda.db.one("SELECT project_id FROM files WHERE original_name='IMG 2231.jpg' OR name='IMG 2231.jpg'")
        hint = [json.loads(r["hints"] or "[]") for r in self.waiting()]
        self.assertTrue((filed or {}).get("project_id") == fladder["id"] or (hint and hint[0] and hint[0][0]["name"] == "Fladder"), (filed, hint))
        self.reda.cfg.set("read_pictures", False)
        self.reda.refresh_vision()
        self.addCleanup(lambda: setattr(sight, "ENABLED", True))
        self.assertEqual(analyze(os.path.join(self.downloads if os.path.exists(os.path.join(self.downloads, "IMG 2231.jpg")) else self.incoming, "IMG 2231.jpg") if False else os.path.join(self.incoming, "IMG 2231.jpg")).text, "")


class LicenceAndTrial(Case):
    def test_a_trial_that_ends_stops_the_filing_and_holds_nothing_back(self):
        from reda import licence
        self.reda.create_project("Harbor Film", template="film", code="HF")
        cfg = self.reda.cfg
        if not licence.STORE.get("organization_id"):
            self.assertEqual(licence.state(cfg, fresh=True)["mode"], "open")             # a test build: no store behind it
        real_store, real_post = dict(licence.STORE), licence._post
        licence.STORE["organization_id"] = "org-test"
        licence.STORE["benefits"] = {}            # this test is about the trial; which keys are Ordna's own is test_licence.py's
        calls = []

        def post(what, body, timeout=20.0):
            calls.append((what, dict(body)))
            if body["key"] != "GOOD-KEY":
                raise ValueError("The store did not accept that key.")
            return {"id": "act-1"} if what == "activate" else {"status": "granted"}
        licence._post = post

        def restore():
            licence.STORE.clear(); licence.STORE.update(real_store); licence._post = real_post; licence._cache["at"] = 0.0
        self.addCleanup(restore)
        self.assertEqual((licence.state(cfg, fresh=True)["mode"], licence.state(cfg)["days_left"]), ("trial", 14))
        self.come(self.doc("Harbor Film budget.pdf", "Budget. Harbor Film."))
        self.assertEqual(self.in_downloads(), [])                                         # in the trial it files as usual
        data = licence._load(cfg); data["since"] = time.time() - 15 * 86400; licence._save(cfg, data)
        self.assertEqual(licence.state(cfg, fresh=True)["mode"], "ended")
        self.come(self.doc("Harbor Film call sheet.pdf", "Call sheet. Harbor Film."))
        self.assertEqual(self.in_downloads(), ["Harbor Film call sheet.pdf"])             # ended: nothing is filed by itself
        self.assertEqual(self.reda.undo_last()["restored"], 1)                            # and nothing you have is held back
        with self.assertRaises(ValueError):
            licence.activate(cfg, "BAD-KEY")
        self.assertEqual(licence.activate(cfg, " GOOD-KEY ")["mode"], "licensed")
        self.assertEqual(calls[-2:], [("activate", {"key": "GOOD-KEY", "organization_id": "org-test", "label": calls[-2][1]["label"]}),
                                      ("validate", {"key": "GOOD-KEY", "organization_id": "org-test", "activation_id": "act-1"})])
        self.come()
        self.assertNotIn("Harbor Film call sheet.pdf", self.in_downloads())               # licensed: it picks up where it stopped
        self.assertEqual(licence.state(cfg)["key"], "…-KEY")


class ALargerLook(Case):
    def test_only_files_ordna_knows_and_never_one_in_the_cloud(self):
        from reda import places
        self.reda.create_project("Harbor Film", template="film", code="HF")
        self.come(self.copy_as("Harbor Film still.jpg"), self.copy_as("mystery clip.mov"), self.doc("loose note.pdf", "A note."))
        app = Setup.app(self)
        filed = self.reda.db.one("SELECT * FROM files WHERE status='filed'")
        loose = {r["name"]: r["id"] for r in self.waiting()}
        info = {f["name"]: f for f in app.peek([filed["id"]], list(loose.values()))}
        self.assertEqual((info["Harbor Film still.jpg"]["shows"], info["mystery clip.mov"]["shows"], info["loose note.pdf"]["shows"]), ("image", "video", ""))
        self.assertEqual(app.preview("file", filed["id"]), (filed["path"], "image/jpeg"))
        self.assertIsNone(app.preview("loose", loose["loose note.pdf"]))                 # not a kind a window can show: no bytes are served
        self.assertIsNone(app.preview("file", 99999))
        real = places.cloud_only
        places.cloud_only = lambda path: True
        try:
            self.assertIsNone(app.preview("file", filed["id"]))
            self.assertIsNone(app.look("file", filed["id"]))
            self.assertTrue(app.peek([filed["id"]], [])[0]["cloud"])
        finally:
            places.cloud_only = real

    def test_a_player_can_ask_for_any_part_of_a_file(self):
        import http.client
        self.come(self.copy_as("mystery clip.mov"))
        app = Setup.app(self)
        ident = self.waiting()[0]["id"]
        path = self.reda.db.one("SELECT path FROM loose WHERE id=?", (ident,))["path"]
        data = open(path, "rb").read()

        def get(url, headers=None, cookie=True):
            conn = http.client.HTTPConnection("127.0.0.1", app.port, timeout=10)
            hdrs = {"Host": "127.0.0.1:%d" % app.port}
            if cookie:
                hdrs["Cookie"] = "reda_session=" + app.token
            hdrs.update(headers or {})
            conn.request("GET", url, headers=hdrs)
            res = conn.getresponse()
            raw = res.read()
            conn.close()
            return res.status, raw, dict(res.getheaders())
        url = "/api/preview/loose/%d" % ident
        status, raw, hdrs = get(url)
        self.assertEqual((status, raw == data, hdrs["Content-Type"], hdrs["Accept-Ranges"]), (200, True, "video/quicktime", "bytes"))
        status, raw, hdrs = get(url, {"Range": "bytes=10-19"})
        self.assertEqual((status, raw, hdrs["Content-Range"]), (206, data[10:20], "bytes 10-19/%d" % len(data)))
        status, raw, hdrs = get(url, {"Range": "bytes=-5"})
        self.assertEqual((status, raw), (206, data[-5:]))
        self.assertEqual(get(url, {"Range": "bytes=%d-" % (len(data) + 5)})[0], 416)
        self.assertEqual(get(url, cookie=False)[0], 403)                                # not without this browser's session
        self.assertEqual(get("/api/preview/loose/999999")[0], 404)
        self.assertEqual(get("/api/preview/file/../../etc/passwd")[0], 400)


if __name__ == "__main__":
    unittest.main(verbosity=2)
