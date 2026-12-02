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
        home = places.home_dir()
        apps = os.path.join(home, "Library", "Application Support")
        cloud = os.path.join(home, "Library", "CloudStorage", "Dropbox")
        made = [p for p in (apps, cloud) if not os.path.isdir(p)]
        for p in (apps, cloud):
            os.makedirs(p, exist_ok=True)
        try:
            self.assertIn("belongs to your apps", no(self.reda, apps))
            self.assertEqual(no(self.reda, cloud), "")                               # a cloud folder is yours, wherever the system keeps it
        finally:
            for p in made:
                os.removedirs(p)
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
        out = app.post("/api/errand/aside", {"paths": [self.b]})
        self.assertEqual(out["moved"], 1)
        self.assertEqual(app.errand.public()["report"]["duplicates"]["groups"], [])
        out = app.post("/api/errand/trash", {"paths": [self.old]})
        self.assertEqual(out["moved"], 1)
        self.assertEqual(app.post("/api/errand/close", {})["state"], "idle")
        with self.assertRaises(ValueError):
            app.post("/api/errand/aside", {"paths": [self.dmg]})                     # closed: send it out again first

    def test_the_octopus_can_be_sent_out_by_name_and_only_when_that_is_all_that_was_said(self):
        from reda.server import App
        from reda.talk import Octopus
        real = self.errand.suggestions
        self.errand.suggestions = lambda: [{"path": self.stuff, "label": "Documents"}, {"path": self.root, "label": "My whole home folder"}]
        self.addCleanup(lambda: setattr(self.errand, "suggestions", real))
        octo = Octopus(App(self.reda, watch=False))
        for said, where in (("Look through my Documents", self.stuff), ("can you go through the documents folder?", self.stuff),
                            ("gå igenom mina dokument", self.stuff), ("Search through the whole computer", self.root),
                            ("look through my home folder please", self.root)):
            a = octo.answer(said)
            self.assertEqual((a.get("errand"), a["act"]["go"]), (where, "tidy"), said)
            self.assertIn("I only read", a["text"])
        for said in ("look through my documents for the contract from March", "where are my documents", "look through Nordlys Film",
                     "go through my desktop", "what is in my documents"):                # more than the order, a folder that is not there, or a question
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


if __name__ == "__main__":
    unittest.main()
