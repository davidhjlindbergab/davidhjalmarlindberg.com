"""1.3: an errand. The octopus is sent through a folder of your choosing, reads only, and says what is kept more than
once and what is big and long untouched; what it lists can be set aside or deleted, undone like any other move; and a
folder it keeps an eye on is gone through on Ordna's rounds."""
from __future__ import annotations

import os
import sys
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_homes as th  # noqa: E402
import test_reda as base  # noqa: E402

setUpModule = base.setUpModule
MB = 1 << 20


def body(text, size=2 * MB):
    seed = ("%s|" % text).encode("utf-8")
    return (seed * (size // len(seed) + 1))[:size]


def age(path, days):
    then = time.time() - days * 86400
    os.utime(path, (then, then))
    return path


class Errands(th.Case):
    def setUp(self):
        super().setUp()
        from reda import errand, homes
        self.errand = errand
        self._big = errand.BIG
        errand.BIG = 3 * MB                                  # a hundred megabytes would make the tests crawl
        self.addCleanup(lambda: setattr(errand, "BIG", self._big))
        if sys.platform == "darwin":                         # a Mac keeps its temporary folders under /private/var: not the system's here
            real = errand._system
            errand._system = lambda: (real()[0], [p for p in real()[1] if p not in ("/var", "/private")])
            self.addCleanup(lambda: setattr(errand, "_system", real))
        self.root = os.path.realpath(self.root)              # the octopus says where things really are
        self.someone = os.path.join(self.root, "someone")    # a made-up home folder: the Trash and "~" are never the real ones
        os.makedirs(self.someone)
        before = os.environ.get("REDA_USER_HOME")
        os.environ["REDA_USER_HOME"] = self.someone
        self.addCleanup(lambda: os.environ.pop("REDA_USER_HOME", None) if before is None else os.environ.__setitem__("REDA_USER_HOME", before))
        self.nordlys = os.path.realpath(self.nordlys)
        self.project = self.reda.adopt(self.nordlys)
        homes.learn(self.reda, self.project["id"])
        self.stuff = os.path.join(self.root, "Stuff")
        s = self.stuff
        self.a = age(th.touch(os.path.join(s, "2023", "holiday film.mov"), body("holiday")), 400)
        self.b = age(th.touch(os.path.join(s, "Copies", "holiday film copy.mov"), body("holiday")), 30)
        self.other = th.touch(os.path.join(s, "Copies", "same size, other film.mov"), body("another"))
        self.old = age(th.touch(os.path.join(s, "Archive", "old render.mov"), body("render", 4 * MB)), 300)
        self.new = th.touch(os.path.join(s, "Archive", "new render.mov"), body("fresh", 4 * MB))
        self.dmg = age(th.touch(os.path.join(s, "Installers", "Editor 4.dmg"), body("dmg", 1 * MB + 7)), 20)
        for hidden in (".cache", "node_modules", "Thing.app", "Photos Library.photoslibrary"):
            th.touch(os.path.join(s, hidden, "x.bin"), body("hidden"))
            th.touch(os.path.join(s, hidden, "y.bin"), body("hidden"))

    def look(self, folder=None, **kw):
        return self.errand.look(self.reda, folder or self.stuff, **kw)

    def names(self, group):
        return [(f["name"], f["keep"], f["movable"]) for f in group["files"]]

    def home(self, path):
        """A made-up home folder for one test, so nothing is ever looked for or made in the real one."""
        before = os.environ.get("REDA_USER_HOME")
        os.environ["REDA_USER_HOME"] = path
        self.addCleanup(lambda: os.environ.pop("REDA_USER_HOME", None) if before is None else os.environ.__setitem__("REDA_USER_HOME", before))
        return os.path.realpath(path)

    def settle(self, app):
        """Wait until the octopus is home and has stopped moving files."""
        for _ in range(600):
            state = app.errand.public()
            if state["state"] != "looking" and not state["working"]:
                return state
            time.sleep(0.05)
        self.fail("the octopus never came home")

    def reads(self, name="full_hash"):
        """Every file the errand reads with this from now on."""
        opened, real = [], getattr(self.errand, name)
        setattr(self.errand, name, lambda p: opened.append(p) or real(p))
        self.addCleanup(lambda: setattr(self.errand, name, real))
        return opened

    # ---------------------------------------------------------------- what it finds
    def test_it_finds_what_is_kept_twice_and_what_is_big_and_old_and_only_reads(self):
        before = self.tree(self.stuff)
        r = self.look()
        self.assertEqual(self.tree(self.stuff), before)                              # nothing moved, nothing made
        d = r["duplicates"]
        self.assertEqual((len(d["groups"]), d["count"], d["extra"]), (1, 1, 2 * MB))
        self.assertEqual(self.names(d["groups"][0]), [("holiday film.mov", True, True), ("holiday film copy.mov", False, True)])   # the older one stays
        self.assertEqual(d["groups"][0]["can"], 1)
        old = r["forgotten"]
        self.assertEqual([(i["name"], i["why"]) for i in old["items"]],
                         [("old render.mov", "Not changed for 9 months"), ("Editor 4.dmg", "An installer you have had for more than two weeks")])
        self.assertEqual((old["count"], old["size"]), (2, 5 * MB + 7))
        self.assertEqual((r["files"], r["cut"], r["cloud"], r["shown"].endswith("Stuff")), (6, False, 0, True))   # hidden folders, packages and node_modules are not its business
        self.assertNotIn("x.bin", str(r))

    def test_a_big_old_file_that_is_also_kept_twice_is_listed_as_a_copy_only(self):
        twin = age(th.touch(os.path.join(self.stuff, "Copies", "old render again.mov"), body("render", 4 * MB)), 250)
        r = self.look()
        self.assertEqual(sorted(g["files"][0]["name"] for g in r["duplicates"]["groups"]), ["holiday film.mov", "old render.mov"])
        self.assertEqual([i["name"] for i in r["forgotten"]["items"]], ["Editor 4.dmg"])
        self.errand.set_aside(self.reda, r, [twin])
        self.assertEqual([i["name"] for i in self.look()["forgotten"]["items"]], ["old render.mov", "Editor 4.dmg"])   # and once it is the only one, as big and old

    def test_two_names_for_one_file_are_not_two_copies(self):
        os.link(self.other, os.path.join(self.stuff, "Copies", "a second name.mov"))
        self.assertEqual(len(self.look()["duplicates"]["groups"]), 1)                # still only the holiday film

    def test_a_file_that_is_still_in_the_cloud_is_never_opened(self):
        from reda import places
        real = places.cloud_stat
        places.cloud_stat = lambda st: st.st_size == 2 * MB or real(st)              # the two-megabyte files are "in the cloud"
        self.addCleanup(lambda: setattr(places, "cloud_stat", real))
        opened = []
        hashed = self.errand.quick_hash
        self.errand.quick_hash = lambda p: opened.append(p) or hashed(p)
        self.addCleanup(lambda: setattr(self.errand, "quick_hash", hashed))
        r = self.look()
        self.assertEqual((r["cloud"], r["duplicates"]["groups"]), (3, []))
        self.assertFalse([p for p in opened if p in (self.a, self.b, self.other)])

    def test_a_copy_in_a_projects_own_folder_stays_and_is_never_touched(self):
        mine = age(th.touch(os.path.join(self.nordlys, "01_Footage", "holiday film.mov"), body("holiday")), 5)
        r = self.look(self.root)
        g = next(g for g in r["duplicates"]["groups"] if g["files"][0]["path"] == mine)
        self.assertEqual((g["files"][0]["keep"], g["files"][0]["own"], g["files"][0]["movable"], g["can"]), (True, True, False, 2))
        with self.assertRaises(ValueError):
            self.errand.set_aside(self.reda, r, [mine])
        self.assertTrue(os.path.isfile(mine))

    def test_a_copy_in_a_folder_other_people_see_is_shown_and_never_touched(self):
        from reda import places
        real = places.is_shared
        places.is_shared = lambda place: True
        self.addCleanup(lambda: setattr(places, "is_shared", real))
        r = self.look()
        self.assertEqual([f["movable"] for f in r["duplicates"]["groups"][0]["files"]], [False, False])
        self.assertEqual(r["duplicates"]["groups"][0]["can"], 0)
        with self.assertRaises(ValueError):
            self.errand.set_aside(self.reda, r, [self.b])

    def test_it_can_be_called_back_and_says_how_far_it_got(self):
        import threading
        stop = threading.Event()
        stop.set()
        r = self.look(stop=stop)
        self.assertEqual((r["stopped"], r["cut"], r["files"]), (True, True, 0))

    def test_a_file_read_once_is_not_read_again_while_it_stays_as_it_was(self):
        seen, opened = {}, []
        hashed = self.errand.quick_hash
        self.errand.quick_hash = lambda p: opened.append(p) or hashed(p)
        self.addCleanup(lambda: setattr(self.errand, "quick_hash", hashed))
        self.look(seen=seen)
        first = len(opened)
        self.assertEqual(first, 5)                                                   # the three films and the two renders: each size that comes more than once
        self.look(seen=seen)
        self.assertEqual(len(opened), first)

    # ---------------------------------------------------------------- acting on it
    def test_set_aside_moves_the_extra_copy_and_undo_puts_it_back(self):
        r = self.look()
        out = self.errand.set_aside(self.reda, r, [self.b, self.old])
        self.assertEqual((out["moved"], out["size"]), (2, 6 * MB))
        aside = os.path.join(self.reda.cfg.library, "Set aside", "Found on an errand", time.strftime("%Y-%m"))
        self.assertEqual(sorted(os.listdir(aside)), ["holiday film copy.mov", "old render.mov"])
        self.assertTrue(os.path.isfile(self.a))                                      # one copy always stays
        self.assertEqual((r["duplicates"]["groups"], r["duplicates"]["extra"]), ([], 0))          # the page shows what is left
        self.assertEqual([i["name"] for i in r["forgotten"]["items"]], ["Editor 4.dmg"])
        self.assertEqual(self.reda.undo_last()["restored"], 2)
        self.assertTrue(os.path.isfile(self.b) and os.path.isfile(self.old))
        again = self.look(self.root)                                                 # and what was set aside is not found as a copy again
        self.assertFalse([g for g in again["duplicates"]["groups"] if any("Set aside" in f["path"] for f in g["files"])])

    def test_the_copy_that_stays_and_anything_not_listed_cannot_be_moved(self):
        r = self.look()
        with self.assertRaises(ValueError):
            self.errand.set_aside(self.reda, r, [self.a])                            # the one that stays
        with self.assertRaises(ValueError):
            self.errand.set_aside(self.reda, r, [self.new, self.other, "/etc/hosts"])   # none of them was listed
        with self.assertRaises(ValueError):
            self.errand.set_aside(self.reda, None, [self.b])
        self.assertEqual(len(self.tree(self.stuff)), 14)

    def test_a_copy_that_changed_since_it_was_seen_is_left_alone(self):
        r = self.look()
        with open(self.b, "r+b") as fh:                                             # the same size, new contents, a new time
            fh.seek(100)
            fh.write(b"edited since")
        with self.assertRaises(ValueError):
            self.errand.set_aside(self.reda, r, [self.b])
        r = self.look()
        self.assertEqual(r["duplicates"]["groups"], [])                              # and it is no copy any more

    def test_an_extra_copy_is_compared_in_full_before_it_moves(self):
        r = self.look()
        then = os.stat(self.b)
        with open(self.b, "r+b") as fh:                                             # changed in the middle, where no sample was taken...
            fh.seek(MB // 2 + 4096)
            fh.write(b"different in the middle")
        os.utime(self.b, (then.st_atime, then.st_mtime))                             # ...and its time put back
        with self.assertRaises(ValueError):
            self.errand.set_aside(self.reda, r, [self.b])
        self.assertTrue(os.path.isfile(self.b))

    def test_delete_goes_to_the_trash_and_comes_back_with_undo(self):
        r = self.look()
        out = self.errand.to_trash(self.reda, r, [self.b])
        self.assertEqual(out["moved"], 1)
        self.assertFalse(os.path.exists(self.b))
        self.assertEqual(r["duplicates"]["groups"], [])
        self.assertEqual(self.reda.undo_last()["restored"], 1)
        self.assertTrue(os.path.isfile(self.b))

    # ---------------------------------------------------------------- where it will not go, and what it keeps an eye on
    def test_it_will_not_go_through_the_computers_own_folders(self):
        from reda import places
        no = self.errand.refuse
        self.assertEqual(no(self.reda, self.stuff), "")
        self.assertIn("not there", no(self.reda, os.path.join(self.root, "Nowhere")))
        self.assertIn("computer's own", no(self.reda, "/" if os.name != "nt" else os.environ.get("SystemRoot", "C:\\Windows")))
        self.assertIn("computer's own", no(self.reda, "/usr" if os.name != "nt" else os.environ.get("SystemRoot", "C:\\Windows")))
        home = self.someone                                                           # never the real home folder
        self.assertEqual(places.home_dir(), home)
        apps = os.path.join(home, "Library", "Application Support")
        cloud = os.path.join(home, "Library", "CloudStorage", "Dropbox")
        for p in (apps, cloud, os.path.join(home, "AppData", "Roaming")):
            os.makedirs(p)
        self.assertIn("belongs to your apps", no(self.reda, apps))
        self.assertIn("belongs to your apps", no(self.reda, os.path.join(home, "AppData", "Roaming")))
        self.assertEqual(no(self.reda, cloud), "")                                   # a cloud folder is yours, wherever the system keeps it
        self.assertIn("Choose a folder first", no(self.reda, ""))
        self.assertIn("Choose a folder first", no(self.reda, "   "))
        aside = th.touch(os.path.join(self.reda.cfg.library, "Set aside", "x.txt"))
        self.assertIn("set aside", no(self.reda, os.path.dirname(aside)))

    def test_a_folder_it_keeps_an_eye_on_is_gone_through_on_the_round(self):
        from reda.server import App
        app = App(self.reda, watch=False)
        self.assertEqual(app.post("/api/errand/keep", {"path": self.stuff, "on": True})["keep"][0]["path"], os.path.realpath(self.stuff))
        self.assertEqual(self.errand.kept(self.reda), [os.path.realpath(self.stuff)])
        found = app.edge.round()
        self.assertEqual((found["copies"], found["extra"], found["old"], found["old_size"]), (1, 2 * MB, 2, 5 * MB + 7))
        state = app.errand.public()                                                  # what it found is there to see in Tidy up
        self.assertEqual((state["state"], state["kept"], len(state["report"]["duplicates"]["groups"])), ("done", True, 1))
        self.assertNotIn("all", state["report"])
        self.assertEqual(app.post("/api/errand/keep", {"path": self.stuff, "on": False})["keep"], [])
        self.assertEqual(app.edge.round()["copies"], 0)
        with self.assertRaises(ValueError):
            app.post("/api/errand/keep", {"path": "/usr" if os.name != "nt" else os.environ.get("SystemRoot", "C:\\Windows"), "on": True})

    def test_the_window_sends_it_out_waits_and_acts_on_what_it_found(self):
        from reda.server import App
        app = App(self.reda, watch=False)
        self.assertEqual(app.errand.public()["state"], "idle")
        with self.assertRaises(ValueError):
            app.post("/api/errand/start", {"path": os.path.join(self.root, "Nowhere")})
        app.post("/api/errand/start", {"path": self.stuff})
        for _ in range(200):
            if app.errand.public()["state"] != "looking":
                break
            time.sleep(0.05)
        state = app.errand.public()
        self.assertEqual((state["state"], state["report"]["files"], state["shown"].endswith("Stuff")), ("done", 6, True))
        with self.assertRaises(ValueError):
            app.post("/api/errand/reveal", {"path": self.new})                       # not something it listed
        self.assertIsNone(state["acted"])
        with self.assertRaises(ValueError):
            app.post("/api/errand/aside", {"paths": [self.b], "at": state["report"]["at"] + 5})   # not the list the window was showing
        with self.assertRaises(ValueError):
            app.post("/api/errand/aside", {"paths": [self.b]})                       # without saying which list it was looking at
        with self.assertRaises(ValueError):
            app.post("/api/errand/aside", {"paths": [self.new], "at": state["report"]["at"]})    # nothing of it is on the list
        self.assertTrue(os.path.isfile(self.b))
        app.post("/api/errand/aside", {"paths": [self.b], "at": state["report"]["at"]})          # in the background: the window asks how it went
        state = self.settle(app)
        did = state["acted"]
        self.assertEqual((did["kind"], did["moved"], did["size"], did["left"]), ("aside", 1, 2 * MB, 0))
        self.assertTrue(did["id"] and "Set aside" in did["folder"])
        self.assertEqual(state["report"]["duplicates"]["groups"], [])
        self.assertFalse(os.path.exists(self.b))
        app.post("/api/errand/trash", {"paths": [self.old, self.new], "at": state["report"]["at"]})   # the one it listed goes; the other was never its to move
        state = self.settle(app)
        self.assertEqual((state["acted"]["kind"], state["acted"]["moved"], state["acted"]["left"]), ("trash", 1, 1))
        self.assertNotEqual(state["acted"]["id"], did["id"])
        self.assertTrue(os.path.isfile(self.new) and not os.path.exists(self.old))
        self.assertEqual(os.listdir(os.path.join(self.someone, ".Trash")), ["old render.mov"])    # the made-up Trash, not the real one
        self.assertEqual(self.reda.undo_last()["restored"], 1)
        self.assertTrue(os.path.isfile(self.old))
        self.assertEqual(app.post("/api/errand/close", {})["state"], "idle")
        with self.assertRaises(ValueError):
            app.post("/api/errand/aside", {"paths": [self.dmg], "at": state["report"]["at"]})    # closed: send it out again first

    def test_the_octopus_can_be_sent_out_by_name_and_only_when_that_is_all_that_was_said(self):
        from reda.server import App
        from reda.talk import Octopus
        real = self.errand.suggestions
        self.errand.suggestions = lambda: [{"path": self.stuff, "label": "Documents"}, {"path": self.root, "label": "My whole home folder"}]
        self.addCleanup(lambda: setattr(self.errand, "suggestions", real))
        octo = Octopus(App(self.reda, watch=False))
        for said, where in (("Look through my Documents", self.stuff), ("can you go through the documents folder?", self.stuff),
                            ("gå igenom mina dokument", self.stuff), ("Sweep through the whole computer", self.root),
                            ("look through my home folder please", self.root)):
            a = octo.answer(said)
            self.assertEqual((a.get("errand"), a["act"]["go"]), (where, "tidy"), said)
            self.assertIn("I only read", a["text"])
        for said in ("look through my documents for the contract from March", "where are my documents", "look through Nordlys Film",
                     "go through my desktop", "what is in my documents", "search through my documents", "dig through the documents",
                     "leta igenom mina dokument"):                # more than the order, a folder that is not there, or a question
            self.assertNotIn("errand", octo.answer(said), said)

    def test_rescue_can_be_pointed_at_another_folder_of_your_own(self):
        from reda.server import App
        app = App(self.reda, watch=False)
        with self.assertRaises(ValueError):
            app.rescue_scan({"folders": [os.path.join(self.root, "Nowhere")]})
        with self.assertRaises(ValueError):
            app.rescue_scan({"folders": ["/usr" if os.name != "nt" else os.environ.get("SystemRoot", "C:\\Windows")]})
        self.assertEqual(app.job.state, "idle")
        th.touch(os.path.join(self.stuff, "Nordlys Film notes.txt"), b"Notes for Nordlys Film, the Abisko shoot.\n" * 30)
        age(os.path.join(self.stuff, "Nordlys Film notes.txt"), 1)
        app.rescue_scan({"folders": [self.stuff], "scope": "projects"})
        for _ in range(400):
            if app.job.state in ("ready", "error"):
                break
            time.sleep(0.05)
        self.assertEqual((app.job.state, app.job.error), ("ready", ""))
        self.assertEqual(app.job.options["folders"], [os.path.realpath(self.stuff)])
        self.assertEqual(app.job.report["counts"]["moved"], 1)                       # the loose file that names the project; nothing from inside its folders

    # ---------------------------------------------------------------- what the review of 1.3.0 found
    def test_rescue_will_not_sort_your_home_a_library_or_a_projects_own_folder(self):
        from reda.server import App
        home = self.home(self.world)
        no = self.errand.refuse_rescue
        self.assertEqual(no(self.reda, self.stuff), "")
        self.assertIn("whole home folder", no(self.reda, home))
        filed = os.path.dirname(th.touch(os.path.join(self.reda.cfg.library, "Some Project", "Docs", "note.txt")))
        self.assertIn("library", no(self.reda, self.reda.cfg.library))
        self.assertIn("library", no(self.reda, filed))                               # and any folder in it
        self.assertIn("holds it", no(self.reda, self.root))                          # the folder the library is in
        self.assertIn("project's own folder", no(self.reda, self.nordlys))
        self.assertIn("project's own folder", no(self.reda, os.path.join(self.nordlys, "01_Footage")))
        self.assertIn("computer's own", no(self.reda, "/usr" if os.name != "nt" else os.environ.get("SystemRoot", "C:\\Windows")))
        app = App(self.reda, watch=False)
        for folder in (home, self.reda.cfg.library, self.root, self.nordlys, "", "  "):
            with self.assertRaises(ValueError):
                app.rescue_scan({"folders": [folder], "scope": "all", "include_folders": True})
        self.assertEqual(app.job.state, "idle")

    def test_rescue_in_another_folder_never_moves_a_folder_whole(self):
        from reda.server import App
        before = self.tree(self.stuff)
        app = App(self.reda, watch=False)
        app.rescue_scan({"folders": [self.stuff], "scope": "all", "include_folders": True, "sweep_general": True})   # asked for, and not given
        for _ in range(400):
            if app.job.state in ("ready", "error"):
                break
            time.sleep(0.05)
        self.assertEqual((app.job.state, app.job.error), ("ready", ""))
        self.assertIs(app.job.options["include_folders"], False)
        self.assertEqual(app.job.report["counts"]["moved"], 0)                       # nothing lies loose in it: its folders are not Rescue's to move
        self.assertEqual(app.job.report["safety"]["ok"], True)
        self.assertEqual(self.tree(self.stuff), before)

    def test_a_blank_folder_is_never_taken_for_where_ordna_happens_to_be(self):
        from reda.server import App
        app = App(self.reda, watch=False)
        for body_ in ({"path": ""}, {"path": "   "}, {}):
            with self.assertRaises(ValueError) as said:
                app.post("/api/errand/start", body_)
            self.assertIn("Choose a folder first", str(said.exception))
            with self.assertRaises(ValueError):
                app.post("/api/errand/keep", dict(body_, on=True))
        self.assertEqual((app.errand.public()["state"], self.errand.kept(self.reda)), ("idle", []))
        with self.assertRaises(ValueError):
            self.errand.keep(self.reda, "", True)

    def test_a_projects_folder_reached_through_a_link_is_still_its_own(self):
        kitchen = os.path.join(self.world, "Documents", "Projects", "Kitchen Job")
        link = os.path.join(self.root, "via")
        try:
            os.symlink(os.path.join(self.world, "Documents", "Projects"), link, target_is_directory=True)
        except (OSError, NotImplementedError):
            self.skipTest("links cannot be made here")
        self.reda.adopt(os.path.join(link, "Kitchen Job"))                           # made a project by the path with the link in it
        mine = age(th.touch(os.path.join(kitchen, "Photos", "site film.mov"), body("site")), 9)
        extra = th.touch(os.path.join(self.stuff, "Copies", "site film copy.mov"), body("site"))
        r = self.look(self.root)
        g = next(g for g in r["duplicates"]["groups"] if any(f["name"] == "site film.mov" for f in g["files"]))
        own = next(f for f in g["files"] if f["name"] == "site film.mov")
        self.assertEqual((own["path"], own["own"], own["movable"], own["keep"]), (os.path.realpath(mine), True, False, True))
        self.assertEqual([f["path"] for f in g["files"] if f["movable"]], [extra])
        self.assertFalse([f for grp in r["duplicates"]["groups"] for f in grp["files"] if f["path"].startswith(link)])   # the link is not walked as a second place
        with self.assertRaises(ValueError):
            self.errand.set_aside(self.reda, r, [os.path.realpath(mine)])
        self.assertTrue(os.path.isfile(mine))
        self.assertIn("project's own folder", self.errand.refuse_rescue(self.reda, os.path.join(link, "Kitchen Job")))

    def test_called_back_in_the_middle_of_many_files_of_one_size_it_stops_there(self):
        import threading
        for i in range(40):
            th.touch(os.path.join(self.stuff, "Same size", "clip %02d.mov" % i), body("clip %02d" % i, 1 * MB + 512))
        stop, opened, hashed = threading.Event(), [], self.errand.quick_hash

        def reading(p):
            opened.append(p)
            if len(opened) == 3:
                stop.set()                                                           # called back while it is reading the third
            return hashed(p)
        self.errand.quick_hash = reading
        self.addCleanup(lambda: setattr(self.errand, "quick_hash", hashed))
        r = self.look(stop=stop)
        self.assertEqual((r["stopped"], r["cut"]), (True, True))
        self.assertLessEqual(len(opened), 4)                                         # not the other forty first

    def test_an_errand_that_never_comes_home_can_be_given_up_on(self):
        import threading
        from reda.server import App
        hang, calls, real = threading.Event(), [], self.errand.look

        def look(reda, folder, *a, **kw):
            calls.append(folder)
            if len(calls) == 1:
                hang.wait(30)                                                        # a drive that never answers, whatever it is told
            return real(reda, folder, *a, **kw)
        self.errand.look = look
        given = self.errand.GIVEN_UP
        self.addCleanup(lambda: (hang.set(), setattr(self.errand, "look", real), setattr(self.errand, "GIVEN_UP", given)))
        app = App(self.reda, watch=False)
        app.post("/api/errand/start", {"path": self.root})
        with self.assertRaises(ValueError):
            app.post("/api/errand/start", {"path": self.stuff})                      # it is out
        state = app.post("/api/errand/stop", {})
        state = app.errand.public()
        self.assertEqual((state["state"], state["called_back"], state["lost"]), ("looking", True, False))
        with self.assertRaises(ValueError):
            app.post("/api/errand/start", {"path": self.stuff})                      # called back a moment ago: give it time
        self.errand.GIVEN_UP = 0.05
        time.sleep(0.15)
        self.assertTrue(app.errand.public()["lost"])
        app.post("/api/errand/start", {"path": self.stuff})                          # given up on: another can go
        state = self.settle(app)
        self.assertEqual((state["state"], state["report"]["files"], state["lost"], state["called_back"]), ("done", 6, False, False))
        hang.set()                                                                   # and when the first one does come home, nobody listens
        time.sleep(0.4)
        state = app.errand.public()
        self.assertEqual((state["state"], state["report"]["files"], state["folder"]), ("done", 6, self.stuff))

    def test_a_round_does_not_swap_the_list_you_are_reading_for_another_folders(self):
        from reda.server import App
        other = os.path.join(self.root, "Other")
        age(th.touch(os.path.join(other, "a", "big one.mov"), body("big one", 5 * MB)), 400)
        age(th.touch(os.path.join(other, "b", "big one again.mov"), body("big one", 5 * MB)), 300)
        app = App(self.reda, watch=False)
        app.post("/api/errand/keep", {"path": other, "on": True})
        app.post("/api/errand/start", {"path": self.stuff})
        mine = self.settle(app)
        found = app.edge.round()                                                     # the round goes through the other folder...
        self.assertEqual((found["copies"], found["extra"]), (1, 5 * MB))
        state = app.errand.public()
        self.assertEqual((state["folder"], state["report"]["at"]), (self.stuff, mine["report"]["at"]))   # ...and leaves this list alone
        app.post("/api/errand/aside", {"paths": [self.b], "at": mine["report"]["at"]})
        self.assertEqual(self.settle(app)["acted"]["moved"], 1)
        app.post("/api/errand/close", {})
        app.edge.round()
        state = app.errand.public()                                                  # nothing being read: now the round's findings show
        self.assertEqual((state["state"], state["folder"], len(state["report"]["duplicates"]["groups"])), ("done", other, 1))

    def test_both_files_are_read_from_end_to_end_once_each_whatever_their_size(self):
        third = age(th.touch(os.path.join(self.stuff, "Copies", "holiday film third.mov"), body("holiday")), 10)
        r = self.look()
        from reda import fingerprint
        whole = fingerprint.identical                                                # the shortcut that trusted big files on their samples is not used
        fingerprint.identical = lambda *a, **kw: self.fail("compared by sample")
        self.addCleanup(lambda: setattr(fingerprint, "identical", whole))
        opened = self.reads()
        out = self.errand.set_aside(self.reda, r, [self.b, third])
        self.assertEqual((out["moved"], out["left"]), (2, 0))
        self.assertEqual(sorted(opened), sorted([self.a, self.b, third]))            # the copy that stays is read once, not once per extra copy

    def test_a_copy_that_went_back_to_the_cloud_is_not_fetched_to_be_compared(self):
        from reda import places
        r = self.look()
        real = places.cloud_stat
        places.cloud_stat = lambda st: st.st_size == 2 * MB or real(st)              # since it looked, the films were sent back to the cloud
        self.addCleanup(lambda: setattr(places, "cloud_stat", real))
        opened, sampled = self.reads(), self.reads("quick_hash")
        with self.assertRaises(ValueError):
            self.errand.set_aside(self.reda, r, [self.b])
        self.assertEqual((opened, sampled), ([], []))
        self.assertTrue(os.path.isfile(self.b))

    def test_where_big_and_small_letters_are_one_folder_the_rules_see_through_them(self):
        fold = self.errand.FOLD
        self.addCleanup(lambda: setattr(self.errand, "FOLD", fold))
        inside = self.errand._inside
        self.errand.FOLD = True                                                      # a Mac or a Windows disk
        self.assertTrue(inside("/users/ME/library/Caches", "/Users/me/Library"))
        self.assertTrue(inside("/SYSTEM/Library", "/System"))
        self.assertEqual(self.errand._norm("/Users/Me/Documents"), self.errand._norm("/users/me/documents"))
        self.assertFalse(inside("/Users/me/Library2", "/Users/me/Library"))
        self.errand.FOLD = False                                                     # a disk where they are two
        if os.name != "nt":
            self.assertFalse(inside("/users/ME/library/Caches", "/Users/me/Library"))

    def test_a_copy_that_has_become_a_projects_own_since_is_left_alone(self):
        r = self.look()
        self.reda.adopt(os.path.join(self.stuff, "Copies"))                          # since it looked, that folder became a project's
        with self.assertRaises(ValueError):
            self.errand.set_aside(self.reda, r, [self.b])
        with self.assertRaises(ValueError):
            self.errand.to_trash(self.reda, r, [self.b])
        self.assertTrue(os.path.isfile(self.b))

    # ---------------------------------------------------------------- what the second review found
    def journal(self):
        return self.reda.db.all("SELECT m.src, m.dst, m.undone, b.origin, b.count FROM moves m JOIN batches b ON b.id=m.batch ORDER BY m.id")

    def test_a_file_is_in_the_journal_before_it_moves_and_ordna_is_not_held_up_while_it_does(self):
        import threading
        from reda import mover
        r = self.look()
        real, seen = mover.move, []

        def move(src, dst):
            free = []                                                                # can somebody else have Ordna meanwhile?
            t = threading.Thread(target=lambda: free.append(self.reda.lock.acquire(timeout=2)) or (free[-1] and self.reda.lock.release()))
            t.start()
            t.join()
            rows = [(m["src"], m["dst"]) for m in self.journal()]
            seen.append((free[0], (src, dst) in rows, os.path.exists(dst)))
            return real(src, dst)
        mover.move = move
        self.addCleanup(lambda: setattr(mover, "move", real))
        out = self.errand.set_aside(self.reda, r, [self.b, self.old])
        self.assertEqual(out["moved"], 2)
        self.assertEqual(seen, [(True, True, False), (True, True, False)])           # free, written down, and not yet moved
        self.assertEqual([(m["origin"], m["count"]) for m in self.journal()], [("tidy", 2), ("tidy", 2)])

    def test_a_file_that_would_not_move_leaves_no_line_in_the_journal_and_no_empty_batch(self):
        from reda import mover
        r = self.look()
        self.errand.set_aside(self.reda, r, [self.old])
        self.assertEqual(self.reda.undo_last()["restored"], 1)
        self.assertEqual(self.reda.undo_redo_state()["redo"]["count"], 1)            # Redo is there...
        r = self.look()
        batches = self.reda.db.one("SELECT COUNT(*) AS n FROM batches")["n"]
        real = mover.move

        def move(src, dst):
            raise PermissionError(13, "in use", src)
        mover.move = move
        self.addCleanup(lambda: setattr(mover, "move", real))
        out = self.errand.set_aside(self.reda, r, [self.b])
        self.assertEqual((out["moved"], out["left"]), (0, 1))
        self.assertTrue(os.path.isfile(self.b))
        self.assertEqual(len(self.journal()), 1)                                     # only the one from before
        self.assertEqual(self.reda.db.one("SELECT COUNT(*) AS n FROM batches")["n"], batches)
        self.assertEqual(self.reda.undo_redo_state()["redo"]["count"], 1)            # ...and a set-aside that moved nothing did not take it away
        self.assertEqual(len(r["duplicates"]["groups"]), 1)                          # and the copy is still on the list

    def test_a_move_to_another_disk_that_cannot_take_the_original_away_leaves_no_second_copy(self):
        import errno
        from reda import mover
        src, dst = self.old, os.path.join(self.root, "elsewhere", "old render.mov")
        rename, remove = mover._rename_new, os.remove

        def other_disk(a, b):
            if a == src:
                raise OSError(errno.EXDEV, "another disk")
            return rename(a, b)

        def in_use(path, *a, **kw):
            if path == src:
                raise PermissionError(13, "open in another app", src)
            return remove(path, *a, **kw)
        mover._rename_new, mover.os.remove = other_disk, in_use
        self.addCleanup(lambda: (setattr(mover, "_rename_new", rename), setattr(os, "remove", remove)))
        with self.assertRaises(PermissionError):
            mover.move(src, dst)
        self.assertTrue(os.path.isfile(src))
        self.assertEqual(os.listdir(os.path.dirname(dst)), [])                       # neither the copy nor a half-made one
        import stat
        self.assertTrue(os.stat(src).st_mode & stat.S_IWRITE)                        # and the original is as it was: not made read-only on the way
        os.remove = remove
        r = self.look()
        mover.os.remove = in_use
        out = self.errand.set_aside(self.reda, r, [self.old])                        # and through an errand: nothing moved, nothing left lying
        self.assertEqual((out["moved"], self.journal()), (0, []))
        aside = os.path.join(self.reda.cfg.library, "Set aside")
        self.assertEqual([f for _, _, fs in os.walk(aside) for f in fs], [])

    def test_rescue_does_not_take_files_out_of_a_folder_other_people_may_see(self):
        from reda import places
        from reda.server import App
        real = places.where
        places.where = lambda path, *a, **kw: dict(real(path, *a, **kw), shared="likely", why="It is on a server, where other people usually work too.") \
            if os.path.realpath(path).startswith(self.stuff) else real(path, *a, **kw)
        self.addCleanup(lambda: setattr(places, "where", real))
        why = self.errand.refuse_rescue(self.reda, self.stuff)
        self.assertIn("other people", why)
        self.assertIn("on a server", why)
        self.assertEqual(self.errand.refuse(self.reda, self.stuff), "")              # it may still be looked through: an errand only reads
        app = App(self.reda, watch=False)
        with self.assertRaises(ValueError):
            app.rescue_scan({"folders": [self.stuff]})

    def test_rescue_asks_again_before_it_moves_anything(self):
        from reda.server import App
        th.touch(os.path.join(self.stuff, "Nordlys Film notes.txt"), b"Notes for Nordlys Film, the Abisko shoot.\n" * 30)
        app = App(self.reda, watch=False)
        app.rescue_scan({"folders": [self.stuff], "scope": "projects"})
        for _ in range(400):
            if app.job.state in ("ready", "error"):
                break
            time.sleep(0.05)
        self.assertEqual(app.job.state, "ready")
        self.reda.adopt(self.stuff)                                                  # since the plan, the folder became a project's own
        before = self.tree(self.stuff)
        with self.assertRaises(ValueError):
            app.rescue_apply()
        self.assertEqual((app.job.state, self.tree(self.stuff)), ("ready", before))

    def test_rescues_room_is_counted_for_the_folder_it_was_pointed_at(self):
        from reda import server
        app = server.App(self.reda, watch=False)
        real = os.stat

        class Elsewhere:                                                             # the same folder, said to be on another disk
            def __init__(self, st):
                self.st = st

            def __getattr__(self, name):
                return self.st.st_dev + 1 if name == "st_dev" else getattr(self.st, name)

        def stat(path, *a, **kw):
            st = real(path, *a, **kw)
            return Elsewhere(st) if isinstance(path, str) and os.path.normpath(path) == self.stuff else st
        server.os.stat = stat
        self.addCleanup(lambda: setattr(os, "stat", real))
        app.job.options = {"folders": [self.stuff]}                                  # that folder is on another disk than the library
        there = app.safety({"bytes_moved": 1000})
        app.job.options = {}                                                         # the folders Ordna keeps clean are on the library's disk
        here = app.safety({"bytes_moved": 1000})
        os.stat = real
        self.assertEqual((there["same_disk"], there["needed"], here["same_disk"], here["needed"]), (False, 1020, True, 0))

    def test_a_folder_that_never_answers_on_a_round_holds_up_nothing_else(self):
        import threading
        from reda.server import App
        dead, fine = os.path.join(self.root, "Dead drive"), self.stuff
        os.makedirs(dead)
        hang, real, calls = threading.Event(), self.errand.look, []

        def look(reda, folder, *a, **kw):
            calls.append(folder)
            if folder == dead:
                hang.wait(30)
            return real(reda, folder, *a, **kw)
        self.errand.look = look
        minutes, grace = self.errand.ON_A_ROUND, self.errand.ROUND_GRACE
        self.errand.ON_A_ROUND, self.errand.ROUND_GRACE = 0.02, 0.3                  # a second and a half of patience
        self.addCleanup(lambda: (hang.set(), setattr(self.errand, "look", real), setattr(self.errand, "ON_A_ROUND", minutes),
                                 setattr(self.errand, "ROUND_GRACE", grace)))
        app = App(self.reda, watch=False)
        for folder in (dead, fine):
            app.post("/api/errand/keep", {"path": folder, "on": True})
        started = time.time()
        found = app.edge.round()                                                     # the round comes home, with what the other folder held
        self.assertLess(time.time() - started, 15)
        self.assertEqual((found["copies"], found["extra"]), (1, 2 * MB))
        self.assertEqual(calls, [dead, fine])
        app.edge.round()
        self.assertEqual(calls, [dead, fine, fine])                                  # the one that never answered is not asked again while it is silent
        hang.set()
        time.sleep(0.5)
        app.edge.round()
        self.assertEqual(calls[-2:], [dead, fine])                                   # once it has answered, it is gone through again

    def test_a_short_look_on_a_round_does_not_replace_the_whole_one_you_are_reading(self):
        from reda.server import App
        app = App(self.reda, watch=False)
        app.post("/api/errand/keep", {"path": self.stuff, "on": True})
        app.post("/api/errand/start", {"path": self.stuff})
        whole = self.settle(app)["report"]
        self.assertFalse(whole["cut"])
        real = self.errand.look
        self.errand.look = lambda *a, **kw: dict(real(*a, **kw), cut=True)           # the round ran out of time in there
        self.addCleanup(lambda: setattr(self.errand, "look", real))
        app.edge.round()
        self.assertEqual(app.errand.public()["report"]["at"], whole["at"])
        self.errand.look = real
        app.edge.round()                                                             # a whole one does take its place
        self.assertNotEqual(app.errand.public()["report"]["at"], whole["at"])

    def test_something_mounted_inside_the_folder_is_another_place(self):
        from types import SimpleNamespace
        entry = lambda dev: SimpleNamespace(stat=lambda follow_symlinks=True: SimpleNamespace(st_dev=dev))   # noqa: E731
        other = self.errand._other_disk
        if os.name == "nt":
            self.assertFalse(other(entry(7), 3))                                     # Windows says it with a junction instead
            return
        self.assertEqual((other(entry(7), 3), other(entry(3), 3), other(entry(7), 0)), (True, False, False))
        real = self.errand._other_disk
        self.errand._other_disk = lambda e, disk: e.name == "Copies"                 # as if a server were mounted there
        self.addCleanup(lambda: setattr(self.errand, "_other_disk", real))
        r = self.look()
        self.assertEqual((r["duplicates"]["groups"], r["files"]), ([], 4))           # not gone into: its copy is not found, and nothing is deleted
        self.assertEqual((r["elsewhere"], self.errand.look(self.reda, os.path.join(self.stuff, "2023"))["elsewhere"]), (1, 0))   # and the report says so

    def test_on_windows_only_a_link_or_a_junction_leads_away_not_every_onedrive_folder(self):
        from types import SimpleNamespace
        def entry(attributes, tag, link=False):
            return SimpleNamespace(is_symlink=lambda: link, stat=lambda follow_symlinks=True: SimpleNamespace(st_file_attributes=attributes, st_reparse_tag=tag))
        away, name = self.errand._leads_away, os.name
        self.assertTrue(away(entry(0, 0, link=True)))
        self.errand.os = SimpleNamespace(name="nt")                                  # the rule as Windows reads it
        self.addCleanup(lambda: setattr(self.errand, "os", os))
        try:
            self.assertFalse(away(entry(0x10, 0)))                                   # a plain folder
            self.assertFalse(away(entry(0x410, 0x9000701A)))                         # a OneDrive folder: a reparse point, and yours
            self.assertFalse(away(entry(0x420, 0x9000001A)))
            self.assertTrue(away(entry(0x410, 0xA0000003)))                          # a junction or a mounted folder
            self.assertTrue(away(entry(0x410, 0xA000000C)))                          # a symbolic link
            self.assertTrue(away(entry(0x400, 0xA000001D)))                          # a link made by Linux on Windows
        finally:
            self.errand.os = os
        self.assertEqual(name, os.name)

    def test_the_copy_that_stays_is_yours_alone_and_not_the_one_in_downloads(self):
        from reda import places
        twin = age(th.touch(os.path.join(self.downloads, "holiday film.mov"), body("holiday")), 900)    # the oldest of them all, in Downloads
        r = self.look(self.root)
        g = next(g for g in r["duplicates"]["groups"] if any(f["path"] == twin for f in g["files"]))
        self.assertEqual([(f["path"], f["keep"]) for f in g["files"]], [(self.a, True), (self.b, False), (twin, False)])   # the leftover in Downloads does not stay
        real = places.is_shared
        team = os.path.join(self.stuff, "2023")
        places.is_shared = lambda place: real(place) or getattr(places, "_asked", "").startswith(team)
        where = places.where
        places.where = lambda path, *a, **kw: (setattr(places, "_asked", os.path.realpath(path)), where(path, *a, **kw))[1]
        self.addCleanup(lambda: (setattr(places, "is_shared", real), setattr(places, "where", where)))
        r = self.look(self.root)                                                     # now the oldest tidy copy is in a folder other people see
        g = next(g for g in r["duplicates"]["groups"] if any(f["path"] == twin for f in g["files"]))
        rows = {f["path"]: (f["keep"], f["movable"], f["shared"]) for f in g["files"]}
        self.assertEqual(rows[self.a], (False, False, True))                         # shown, never touched, and not the one counted on to stay
        self.assertEqual(rows[self.b], (True, True, False))                          # a copy that is yours alone stays
        self.assertEqual((rows[twin], g["can"]), ((False, True, False), 1))

    def test_a_name_no_text_can_hold_is_passed_over_and_never_stops_an_answer(self):
        if os.name == "nt" or sys.platform == "darwin":
            self.skipTest("this disk does not take such a name")
        odd = os.path.join(os.fsencode(self.stuff), b"Copies", b"holiday \xff film.mov")
        with open(odd, "wb") as fh:
            fh.write(body("holiday"))
        r = self.look()
        self.assertEqual((r["files"], len(r["duplicates"]["groups"][0]["files"])), (6, 2))   # not counted, not listed
        import json
        json.dumps({"name": os.fsdecode(odd)}, ensure_ascii=False).encode("utf-8", "replace")     # and the server's way of answering takes any name

    def test_backups_are_not_gone_through_for_copies(self):
        for name in ("Backups.backupdb", "FileHistory", "WindowsImageBackup"):
            th.touch(os.path.join(self.stuff, name, "Mac", "2026-01-01", "holiday film.mov"), body("holiday"))
        r = self.look()
        self.assertEqual((r["files"], len(r["duplicates"]["groups"][0]["files"])), (6, 2))

    def test_the_remembered_samples_let_go_of_what_is_no_longer_asked_for(self):
        cap = self.errand.REMEMBERED
        self.errand.REMEMBERED = 5
        self.addCleanup(lambda: setattr(self.errand, "REMEMBERED", cap))
        seen = {("/gone/%d" % i, 1, 1): "x" for i in range(5)}                       # full of files that are not there any more
        self.look(seen=seen)
        self.assertFalse([k for k in seen if k[0].startswith("/gone/")])
        self.look(seen=seen)
        self.assertEqual(len(seen), 5)                                               # and now it holds this folder's

    def test_calling_back_when_nothing_is_out_changes_nothing(self):
        from reda.server import App
        app = App(self.reda, watch=False)
        app.post("/api/errand/stop", {})
        self.assertEqual((app.errand.public()["called_back"], app.errand._called_back), (False, 0.0))
        app.post("/api/errand/start", {"path": self.stuff})                          # so the next one is not called back before it has set off
        state = self.settle(app)
        self.assertEqual((state["state"], state["report"]["stopped"], state["report"]["files"]), ("done", False, 6))

    # ---------------------------------------------------------------- what the third review found
    def other_disk(self, src):
        """From here on, moving this file is a move to another disk: copied, checked, and only then taken away."""
        import errno
        from reda import mover
        rename = mover._rename_new

        def cannot(a, b):
            if a == src:
                raise OSError(errno.EXDEV, "another disk")
            return rename(a, b)
        mover._rename_new = cannot
        self.addCleanup(lambda: setattr(mover, "_rename_new", rename))

    def test_a_disk_that_took_the_original_away_and_then_said_it_failed_never_costs_the_file(self):
        from reda import mover
        src, dst = self.old, os.path.join(self.root, "elsewhere", "old render.mov")
        with open(src, "rb") as fh:
            whole = fh.read()
        self.other_disk(src)
        remove = os.remove

        def late(path, *a, **kw):                                                    # a network disk: gone, and then an error
            remove(path, *a, **kw)
            if path == src:
                raise OSError(5, "the answer was lost on the way", src)
        mover.os.remove = late
        self.addCleanup(lambda: setattr(os, "remove", remove))
        mover.move(src, dst)                                                         # the move happened, and says so
        os.remove = remove
        self.assertFalse(os.path.exists(src))
        with open(dst, "rb") as fh:
            self.assertEqual(fh.read(), whole)                                       # the one copy there is, is whole

    def test_undo_waits_until_the_octopus_has_finished_moving(self):
        from reda import mover
        r = self.look()
        real, said = mover.move, []

        def move(src, dst):
            if not said:                                                             # Undo is pressed while the first file is on its way
                try:
                    self.reda.undo_last()
                    said.append("undone")
                except ValueError as exc:
                    said.append(str(exc))
            return real(src, dst)
        mover.move = move
        self.addCleanup(lambda: setattr(mover, "move", real))
        out = self.errand.set_aside(self.reda, r, [self.b, self.old])
        self.assertEqual(out["moved"], 2)
        self.assertIn("still moving", said[0])
        self.assertEqual([m["undone"] for m in self.journal()], [0, 0])              # nothing was marked as put back that was not
        self.assertEqual(self.reda.busy_batches, set())
        self.assertEqual(self.reda.undo_batch(out["batch"]), {"restored": 2, "missing": 0})      # and afterwards Undo puts every one back
        self.assertTrue(os.path.isfile(self.b) and os.path.isfile(self.old))
        r = self.look()
        mover.move = real
        out = self.errand.to_trash(self.reda, r, [self.b])                           # the same for a delete
        self.assertEqual((out["moved"], self.reda.busy_batches), (1, set()))
        self.assertEqual(self.reda.undo_last()["restored"], 1)

    def test_whatever_stops_a_move_a_file_that_stayed_leaves_no_line_and_no_batch(self):
        from reda import mover
        r = self.look()
        self.errand.set_aside(self.reda, r, [self.old])
        self.reda.undo_last()                                                        # so there is something to redo
        r = self.look()
        batches = self.reda.db.one("SELECT COUNT(*) AS n FROM batches")["n"]
        real = mover.move

        def move(src, dst):
            raise RuntimeError("something nobody expected")
        mover.move = move
        self.addCleanup(lambda: setattr(mover, "move", real))
        with self.assertRaises(RuntimeError):
            self.errand.set_aside(self.reda, r, [self.b])
        self.assertTrue(os.path.isfile(self.b))
        self.assertEqual(len(self.journal()), 1)                                     # only the earlier one
        self.assertEqual(self.reda.db.one("SELECT COUNT(*) AS n FROM batches")["n"], batches)
        self.assertEqual((self.reda.undo_redo_state()["redo"]["count"], self.reda.busy_batches), (1, set()))
        mover.move = real
        made = os.makedirs

        def full(path, *a, **kw):                                                    # and when the Set aside folder cannot even be made
            if "Set aside" in path and not os.path.isdir(path):
                raise OSError(28, "No space left on device", path)
            return made(path, *a, **kw)
        import shutil
        shutil.rmtree(os.path.join(self.reda.cfg.library, "Set aside"))
        self.errand.os.makedirs = full
        self.addCleanup(lambda: setattr(os, "makedirs", made))
        with self.assertRaises(ValueError) as said:
            self.errand.set_aside(self.reda, r, [self.b])
        os.makedirs = made
        self.assertIn("could not be made", str(said.exception))
        self.assertEqual(self.reda.db.one("SELECT COUNT(*) AS n FROM batches")["n"], batches)
        self.assertEqual(self.reda.undo_redo_state()["redo"]["count"], 1)

    def test_the_history_says_how_many_moved_not_how_many_were_asked_for(self):
        from reda import mover
        r = self.look()
        real = mover.move

        def move(src, dst):
            if src == self.old:
                raise PermissionError(13, "in use", src)
            return real(src, dst)
        mover.move = move
        self.addCleanup(lambda: setattr(mover, "move", real))
        out = self.errand.set_aside(self.reda, r, [self.b, self.old, self.dmg])
        self.assertEqual((out["moved"], out["left"]), (2, 1))
        batch = self.reda.db.one("SELECT label, count FROM batches WHERE id=?", (out["batch"],))
        self.assertEqual((batch["label"], batch["count"]), ("Set aside 2 files", 2))
        self.assertEqual(self.reda.undo_redo_state()["undo"]["label"], "Set aside 2 files")
        self.assertEqual([i["name"] for i in r["forgotten"]["items"]], ["old render.mov"])       # the one that stayed is still on the list

    # ---------------------------------------------------------------- what the run on real Windows found
    def test_a_read_only_file_moves_to_another_disk_and_is_read_only_there(self):
        import stat
        from reda import mover
        src, dst = self.old, os.path.join(self.root, "elsewhere", "old render.mov")
        with open(src, "rb") as fh:
            whole = fh.read()
        os.chmod(src, stat.S_IREAD)
        self.addCleanup(lambda: [os.chmod(p, stat.S_IWRITE | stat.S_IREAD) for p in (src, dst) if os.path.exists(p)])
        self.other_disk(src)
        mover.move(src, dst)
        self.assertFalse(os.path.exists(src))
        self.assertEqual(os.listdir(os.path.dirname(dst)), ["old render.mov"])       # no half-made copy beside it
        self.assertFalse(os.stat(dst).st_mode & stat.S_IWRITE)                       # read-only there, as it was here
        with open(dst, "rb") as fh:
            self.assertEqual(fh.read(), whole)

    def test_a_read_only_file_that_cannot_be_taken_away_stays_as_it_was(self):
        import stat
        from reda import mover
        src, dst = self.old, os.path.join(self.root, "elsewhere", "old render.mov")
        os.chmod(src, stat.S_IREAD)
        self.addCleanup(lambda: os.path.exists(src) and os.chmod(src, stat.S_IWRITE | stat.S_IREAD))
        self.other_disk(src)
        remove = os.remove

        def in_use(path, *a, **kw):
            if path == src:
                raise PermissionError(13, "open in another app", src)
            return remove(path, *a, **kw)
        mover.os.remove = in_use
        self.addCleanup(lambda: setattr(os, "remove", remove))
        with self.assertRaises(PermissionError):
            mover.move(src, dst)
        os.remove = remove
        self.assertTrue(os.path.isfile(src))
        self.assertFalse(os.stat(src).st_mode & stat.S_IWRITE)                       # still read-only
        self.assertEqual(os.listdir(os.path.dirname(dst)), [])                       # and the copy that was made is taken back, read-only or not


if __name__ == "__main__":
    unittest.main()
