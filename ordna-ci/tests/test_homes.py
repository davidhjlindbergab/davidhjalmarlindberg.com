"""Projects that live in a folder of their own, anywhere: finding those folders, getting to
know them, and putting new files where files like them already are, without changing them."""
from __future__ import annotations

import json
import os
import shutil
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fixtures  # noqa: E402
import test_reda as base  # noqa: E402

setUpModule = base.setUpModule


def touch(path, body=b"x" * 64):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as fh:
        fh.write(body)
    return path


def build_world(root):
    """A made-up home folder with a Documents folder, a Dropbox and a code folder in it."""
    world = os.path.join(root, "world")
    docs, box = os.path.join(world, "Documents"), os.path.join(world, "Dropbox")
    n = os.path.join(docs, "Projects", "Nordlys Film")
    for name in ("A001_C003.mp4", "A001_C004.mp4", "interview.mov"):
        touch(os.path.join(n, "01_Footage", name))
    for name in ("theme.wav", "vo_01.wav"):
        touch(os.path.join(n, "02_Audio", name))
    os.makedirs(os.path.join(n, "03_Stills"))
    shutil.copyfile(base.MADE["stills"][0], os.path.join(n, "03_Stills", "opening frame.png"))
    shutil.copyfile(base.MADE["stills"][1], os.path.join(n, "03_Stills", "keeper.png"))
    touch(os.path.join(n, "Project Files", "Nordlys.prproj"))
    os.makedirs(os.path.join(n, "Docs"))
    fixtures.docx(os.path.join(n, "Docs", "brief.docx"), "Brief\nAurora Borealis AB\nA documentary about "
                  "the northern lights over Abisko, shot in February. Aurora timelapse and interviews.")
    fixtures.docx(os.path.join(n, "Docs", "schedule.docx"), "Shooting schedule for Abisko, February.")
    kitchen = os.path.join(docs, "Projects", "Kitchen Job")
    for name in ("plan.dwg", "section.dwg"):
        touch(os.path.join(kitchen, "Drawings", name))
    for i in range(4):
        touch(os.path.join(kitchen, "Photos", "IMG_%d.jpg" % i))
    touch(os.path.join(kitchen, "offer.pdf"))
    for i in range(9):
        touch(os.path.join(docs, "Taxes 2025", "receipt %d.pdf" % i))
    acme = os.path.join(box, "Clients", "Acme Spot")
    touch(os.path.join(acme, "Acme Spot.aep"))
    touch(os.path.join(acme, "renders", "v1.mov"))
    touch(os.path.join(acme, "audio", "mix.wav"))
    touch(os.path.join(world, "code", "reda", "pyproject.toml"))
    touch(os.path.join(world, "code", "reda", ".git", "HEAD"))
    touch(os.path.join(world, "code", "reda", "src", "main.py"))
    return {"world": world, "nordlys": n, "kitchen": kitchen,
            "roots": [("This Mac", docs), ("Dropbox", box), ("This Mac", os.path.join(world, "code"))]}


class Case(base.Case):
    def setUp(self):
        super().setUp()
        self.reda.cfg.data["context_filing"] = "similar"
        self.reda.cfg.data["undecided"] = "leave"
        made = build_world(self.root)
        self.world, self.nordlys, self.roots = made["world"], made["nordlys"], made["roots"]
        self.w = self.watcher()

    def come(self, *names):
        for n in names:
            self.arrive(os.path.basename(n))
        return self.pump(self.w)

    def new(self, name, src=None, copy=shutil.copyfile):
        copy(src or base.MADE["reference"], os.path.join(self.incoming, name))
        return name

    def tree(self, root):
        return sorted(os.path.relpath(os.path.join(d, f), root) for d, _, fs in os.walk(root) for f in fs)


class Finding(Case):
    def test_it_finds_the_folders_that_are_projects_wherever_they_are(self):
        from reda import discover
        known = [{"id": 7, "name": "Acme Spot", "aliases": []}]
        res = discover.find(known, roots=self.roots, use_spotlight=False, shelves=[self.downloads])
        found = {f["name"]: f for f in res["found"]}
        self.assertEqual(sorted(found), ["Acme Spot", "Kitchen Job", "Nordlys Film", "reda"])    # not Projects, Clients, Taxes
        self.assertEqual(res["found"][0]["name"], "Acme Spot")             # the one you already have a project for comes first
        self.assertEqual((found["Acme Spot"]["matches"], found["Acme Spot"]["place"]), (7, "Dropbox"))
        self.assertEqual([found[n]["kind"] for n in ("Nordlys Film", "Kitchen Job", "reda", "Acme Spot")],
                         ["film", "build", "code", "film"])
        self.assertIn("it holds a Premiere project (Nordlys.prproj)", found["Nordlys Film"]["why"])
        self.assertIn("it holds a Git repository (.git)", found["reda"]["why"])
        self.assertTrue(res["finished"] and res["looked"] == ["Dropbox", "This Mac"])
        again = discover.find(known, roots=self.roots, use_spotlight=False, skip=[found["Kitchen Job"]["path"]])
        self.assertNotIn("Kitchen Job", [f["name"] for f in again["found"]])
        # a loose-file name that keeps turning up counts too, and says so
        res = discover.find([{"id": None, "name": "Kitchen", "aliases": []}], roots=self.roots, use_spotlight=False)
        why = next(f for f in res["found"] if f["name"] == "Kitchen Job")["why"]
        self.assertEqual(why[0], "it is named Kitchen, like many of your loose files")

    def test_only_one_projects_own_folder_can_be_its_home(self):
        from reda import homes
        for bad in (self.lib, os.path.dirname(self.lib), self.downloads, os.path.join(self.root, "nowhere")):
            with self.assertRaises(ValueError):
                homes.check(self.reda, bad)
        self.reda.adopt(self.nordlys)
        with self.assertRaises(ValueError) as said:
            self.reda.adopt(self.nordlys)
        self.assertEqual(str(said.exception), "That folder is already the home of Nordlys Film.")


class Living(Case):
    def adopt(self):
        from reda import homes
        before = self.tree(self.nordlys)
        p = self.reda.adopt(self.nordlys, template="film")
        got = homes.learn(self.reda, p["id"])
        self.assertEqual((p["name"], p["home"], p["root"], self.tree(self.nordlys)), ("Nordlys Film", 1, self.nordlys, before))
        self.assertEqual((got["files"], got["documents"], got["pictures"]), (10, 2, 2))
        return self.reda.db.project(p["id"])

    def test_new_files_go_where_files_like_them_already_are_and_keep_their_names(self):
        p = self.adopt()
        self.assertEqual(sorted(self.reda.mind.about(p["id"], 30))[:3], ["abisko", "aurora", "borealis"])
        names = [self.new("Nordlys Film - contract.pdf", fixtures_pdf(self, "Avtal mellan parterna.")),
                 self.new("nordlys teaser v2.mp4", base.MADE["exports"][0]), self.new("Nordlys Film titles.otf", base.MADE["lut"]),
                 self.new("northern lights timelapse aurora abisko.jpg")]
        done = {d.name: d for d in self.come(*names)}
        where = lambda n: os.path.relpath(done[n].dest, self.nordlys)      # noqa: E731
        self.assertEqual(where("Nordlys Film - contract.pdf"), os.path.join("Docs", "Nordlys Film - contract.pdf"))
        self.assertEqual(done["Nordlys Film - contract.pdf"].note, "where this project keeps files like it")
        self.assertEqual((where("nordlys teaser v2.mp4"), done["nordlys teaser v2.mp4"].reason, done["nordlys teaser v2.mp4"].guess),
                         (os.path.join("01_Footage", "nordlys teaser v2.mp4"), "its name has “nordlys” in it, like Nordlys Film", True))
        font = done["Nordlys Film titles.otf"]     # no folder for fonts: Ordna asks, and suggests one named like the others
        self.assertEqual((font.action, font.held, font.hints[0]["style"], font.hints[0]["plain"]), ("leave", True, "04_Fonts", "Fonts"))
        aurora = done["northern lights timelapse aurora abisko.jpg"]          # nothing but what the brief talks about
        self.assertEqual((aurora.project_name, where(aurora.name)), ("Nordlys Film", os.path.join("03_Stills", aurora.name)))
        self.assertEqual(self.in_downloads(), ["Nordlys Film titles.otf"])
        batch = self.reda.db.one("SELECT id FROM batches ORDER BY ts DESC")["id"]
        self.reda.undo_batch(batch)                            # and one click takes them all out again
        self.assertEqual(self.in_downloads(), sorted(names))
        self.assertFalse(os.path.exists(os.path.join(self.nordlys, "New from Ordna")))
        self.assertFalse(os.path.exists(os.path.join(self.nordlys, "04_Fonts")))
        self.assertEqual(len(self.tree(self.nordlys)), 10)

    def in_downloads(self):
        return sorted(os.listdir(self.downloads))

    def test_it_knows_what_is_already_in_the_folder(self):
        self.adopt()
        # the same file again is a repeat, even though Ordna never filed the first one
        shutil.copyfile(os.path.join(self.nordlys, "03_Stills", "keeper.png"), os.path.join(self.incoming, "keeper.png"))
        clip = os.path.basename(base.MADE["clips"][0])
        done = {d.name: d for d in self.come("keeper.png", clip)}
        self.assertEqual((done["keeper.png"].action, done["keeper.png"].reason),
                         ("duplicate", "Same file as keeper.png, already in Nordlys Film"))
        # a generated clip that starts on a still in the folder belongs with it
        self.assertEqual((done[clip].project_name, done[clip].reason, os.path.dirname(os.path.relpath(done[clip].dest, self.nordlys))),
                         ("Nordlys Film", "it starts on the same frame as opening frame.png", "01_Footage"))

    def test_when_the_folder_is_not_connected_files_wait_for_it(self):
        self.adopt()
        away = self.nordlys + " (unplugged)"
        os.rename(self.nordlys, away)
        self.pump(self.w)
        done = self.come(self.new("Nordlys Film notes.pdf", fixtures_pdf(self, "Notes from the shoot.")))
        self.assertEqual((done[0].action, done[0].waiting), ("leave", True))
        self.assertTrue(done[0].reason.startswith("Nordlys Film's folder is not connected right now"), done[0].reason)
        self.assertEqual(self.in_downloads(), ["Nordlys Film notes.pdf"])
        os.rename(away, self.nordlys)                          # the drive is plugged back in
        self.w.last_reach = self.w.last_look = 0.0
        moved = self.pump(self.w)
        self.assertEqual([os.path.relpath(d.dest, self.nordlys) for d in moved], [os.path.join("Docs", "Nordlys Film notes.pdf")])

    def test_a_project_you_already_have_can_move_into_its_folder(self):
        from reda import homes
        p = self.reda.create_project("Nordlys", template="film")
        self.reda.adopt(self.nordlys, project_id=p["id"])
        homes.learn(self.reda, p["id"])
        p = self.reda.db.project(p["id"])
        self.assertEqual((p["name"], p["home"], p["root"]), ("Nordlys", 1, self.nordlys))
        done = self.come(self.new("Nordlys poster.png"))
        self.assertEqual(os.path.relpath(done[0].dest, self.nordlys), os.path.join("03_Stills", "Nordlys poster.png"))


def fixtures_pdf(case, text):
    path = os.path.join(case.root, "made-%d.pdf" % len(os.listdir(case.root)))
    fixtures.pdf(path, text)
    return path



class ItsOwnFolders(Case):
    """A project that already has a folder: Ordna finds it by name, reads how its folders are named, and asks before
    it makes a new one, offering a name in the same way."""

    def setUp(self):
        super().setUp()
        self.reda.cfg.data["context_filing"] = "similar"
        self.reda.cfg.data["undecided"] = "leave"
        self.drive = os.path.join(self.root, "world", "Drive", "Projects")
        self.tuv = os.path.join(self.drive, "03_Tuvstar")
        for n in ("01_audio", "02_edit", "03_export"):
            os.makedirs(os.path.join(self.tuv, n))
        for n in ("01_Dinos", "02_Dolly"):
            os.makedirs(os.path.join(self.drive, n))
        touch(os.path.join(self.tuv, "02_edit", "cut.prproj"))
        self.w = self.watcher()

    def come(self, *names):
        for n in names:
            self.arrive(os.path.basename(n))
        return {d.name: d for d in self.pump(self.w)}

    def new(self, name, src=None):
        shutil.copyfile(src or base.MADE["reference"], os.path.join(self.incoming, name))
        return name

    def folders(self, root):
        return sorted(d for d in os.listdir(root) if os.path.isdir(os.path.join(root, d)))

    def test_it_reads_how_folders_are_named(self):
        from reda import homes
        p = {"root": self.tuv, "home": 1}
        self.assertEqual((homes.suggest(p, "video"), homes.suggest(p, "image"), homes.suggest(p, "doc", ("04_video",))),
                         ("04_video", "04_images", "05_documents"))
        cases = {("Ljud", "Bilder", "Manus"): ("video", "Video"), ("01 - AUDIO", "02 - FOOTAGE"): ("image", "03 - IMAGES"),
                 ("Sounds", "Clips"): ("doc", "Documents"), ("1.audio", "2.video"): ("image", "3.images")}
        for i, (names, (kind, want)) in enumerate(cases.items()):
            root = os.path.join(self.root, "style%d" % i)
            for n in names:
                os.makedirs(os.path.join(root, n))
            self.assertEqual(homes.suggest({"root": root, "home": 1}, kind), want, names)
        alone = os.path.join(self.root, "alone")
        os.makedirs(os.path.join(alone, "stuff"))             # one unnumbered folder is no way of naming to follow
        self.assertEqual(homes.suggest({"root": alone, "home": 1}, "video"), "")
        self.assertEqual(homes.suggest({"root": self.tuv, "home": 0}, "video"), "")        # the library has its own folders

    def test_it_finds_the_folder_a_project_already_has(self):
        from reda import homes
        world = os.path.join(self.root, "world")
        found = homes.named_folders(self.reda, "Tuvstar", roots=[world])
        self.assertEqual([(f["path"], f["folders"], f["exact"]) for f in found],
                         [(os.path.realpath(self.tuv), ["01_audio", "02_edit", "03_export"], True)])
        self.assertEqual(homes.named_folders(self.reda, "tuvstar", roots=[])[:1], [])       # nowhere to look: nothing found
        self.assertEqual(homes.named_folders(self.reda, "x", roots=[world]), [])
        p = self.reda.adopt(self.tuv, name="Tuvstar")
        self.assertEqual(homes.named_folders(self.reda, "Tuvstar", roots=[world]), [])      # already a project's home
        # beside the folders of the projects you have, without looking anywhere else
        self.assertEqual([os.path.basename(f["path"]) for f in homes.named_folders(self.reda, "Dolly")], ["02_Dolly"])
        self.assertEqual((p["name"], json.loads(p["layout"])), ("Tuvstar", {"named:audio": "01_audio"}))

    def test_it_asks_before_a_new_folder_and_names_it_your_way(self):
        from reda import homes
        p = self.reda.adopt(self.tuv, name="Tuvstar")
        homes.learn(self.reda, p["id"])
        done = self.come(self.new("tuvstar scene 01.mp4", base.MADE["exports"][0]), self.new("tuvstar theme.wav", base.MADE["lut"]))
        clip, sound = done["tuvstar scene 01.mp4"], done["tuvstar theme.wav"]
        self.assertEqual((sound.action, os.path.relpath(sound.dest, self.tuv)), ("file", os.path.join("01_audio", "tuvstar theme.wav")))
        self.assertEqual(sound.note, "the folder this project has for that kind of file")     # an empty folder, by its name
        self.assertEqual((clip.action, clip.held), ("leave", True))
        hint = clip.hints[0]
        self.assertEqual((hint["new"], hint["style"], hint["plain"], hint["kind"]), (True, "04_video", "Video", "video"))
        self.assertIn("asks what to call one", clip.reason)
        self.assertEqual(self.folders(self.tuv), ["01_audio", "02_edit", "03_export"])           # nothing was made
        waiting = [r["id"] for r in self.reda.db.all("SELECT id FROM loose WHERE status='waiting'")]
        self.assertEqual([(n["kind"], n["style"], n["plain"], n["files"]) for n in self.reda.folders_needed(p["id"], ids=waiting)],
                         [("video", "04_video", "Video", 1)])
        said = self.reda.set_place(p["id"], "video", "04_video")
        self.assertEqual((said["folder"], said["made"]), ("04_video", True))
        hint = json.loads(self.reda.db.one("SELECT hints FROM loose WHERE status='waiting'")["hints"])[0]
        self.assertEqual((hint["new"], hint["to"]), (False, "04_video"))                         # the same question is answered
        self.assertEqual(self.reda.folders_needed(p["id"], ids=waiting), [])
        moved = self.reda.assign_loose(p["id"], ids=waiting)
        self.assertEqual([os.path.relpath(d.dest, self.tuv) for d in moved], [os.path.join("04_video", "tuvstar scene 01.mp4")])
        again = self.come(self.new("tuvstar scene 02.mp4", base.MADE["clips"][1]))["tuvstar scene 02.mp4"]
        self.assertEqual((again.action, os.path.relpath(again.dest, self.tuv), again.note),          # asked once, remembered
                         ("file", os.path.join("04_video", "tuvstar scene 02.mp4"), "the folder you chose for files like it"))
        self.assertFalse(os.path.exists(os.path.join(self.tuv, "New from Ordna")))
        self.reda.undo_file(again.file_id)
        self.assertTrue(os.path.exists(os.path.join(self.incoming, "tuvstar scene 02.mp4")))

    def test_ordnas_own_name_or_a_folder_made_in_finder_work_too(self):
        from reda import homes
        p = self.reda.adopt(self.tuv, name="Tuvstar")
        homes.learn(self.reda, p["id"])
        still = self.come(self.new("tuvstar poster.png", base.MADE["stills"][0]))["tuvstar poster.png"]
        self.assertEqual((still.action, still.hints[0]["style"], still.hints[0]["plain"]), ("leave", "04_images", "Images"))
        self.reda.set_place(p["id"], "image", "Images")                                        # Ordna's own name, at the top
        ids = [r["id"] for r in self.reda.db.all("SELECT id FROM loose WHERE status='waiting'")]
        self.assertEqual([os.path.relpath(d.dest, self.tuv) for d in self.reda.assign_loose(p["id"], ids=ids)],
                         [os.path.join("Images", "tuvstar poster.png")])
        os.makedirs(os.path.join(self.tuv, "05_video"))                                        # made by hand, after Ordna looked
        homes._LIVE.clear()
        clip = self.come(self.new("tuvstar scene 03.mp4", base.MADE["clips"][2]))["tuvstar scene 03.mp4"]
        self.assertEqual((clip.action, os.path.relpath(clip.dest, self.tuv)), ("file", os.path.join("05_video", "tuvstar scene 03.mp4")))
        for bad in ("../outside", "/etc", ".hidden", "a/../../b", "", "a:b"):
            with self.assertRaises(ValueError, msg=bad):
                self.reda.set_place(p["id"], "doc", bad)
        self.assertEqual(self.reda.set_place(p["id"], "doc", os.path.join(self.tuv, "02_edit"), override=True)["folder"], "02_edit")
        lib = self.reda.create_project("Loose Ends")
        with self.assertRaises(ValueError):
            self.reda.set_place(lib["id"], "video", "Video")

    def test_a_folder_with_no_way_of_naming_still_asks_before_a_folder_is_made(self):
        from reda import homes
        bare = os.path.join(self.drive, "Fladder")
        touch(os.path.join(bare, "notes.txt"))
        touch(os.path.join(bare, "stuff", "old cut.mp4"))
        p = self.reda.adopt(bare, name="Fladder")
        homes.learn(self.reda, p["id"])
        clip = self.come(self.new("fladder intro.mp4", base.MADE["exports"][0]))["fladder intro.mp4"]
        hint = clip.hints[0]                                   # Ordna's own name, or the folder the one clip there lies in
        self.assertEqual((clip.action, hint["new"], hint["style"], hint["plain"], hint["seen"]), ("leave", True, "", "Video", "stuff"))
        self.assertEqual(sorted(os.listdir(bare)), ["notes.txt", "stuff"])
        ids = [r["id"] for r in self.reda.db.all("SELECT id FROM loose WHERE status='waiting'")]
        self.assertEqual([(n["style"], n["plain"], n["seen"]) for n in self.reda.folders_needed(p["id"], ids=ids)], [("", "Video", "stuff")])
        self.reda.set_place(p["id"], "video", "stuff")
        self.assertEqual([os.path.relpath(d.dest, bare) for d in self.reda.assign_loose(p["id"], ids=ids)],
                         [os.path.join("stuff", "fladder intro.mp4")])
        # where Ordna made a folder of its own before this version, it goes on using it without asking
        touch(os.path.join(bare, "New from Ordna", "Images", "old.png"))
        still = self.come(self.new("fladder poster.png", base.MADE["stills"][0]))["fladder poster.png"]
        self.assertEqual((still.action, os.path.relpath(still.dest, bare)),
                         ("file", os.path.join("New from Ordna", "Images", "fladder poster.png")))

    def test_a_new_project_with_the_same_folders_as_one_you_have(self):
        from reda import homes
        p = self.reda.adopt(self.tuv, name="Tuvstar")
        homes.learn(self.reda, p["id"])
        self.reda.set_place(p["id"], "video", "04_video")
        os.makedirs(os.path.join(self.tuv, "04_video", "ai"))
        before = sorted(os.listdir(self.tuv))
        q = self.reda.create_like("Fladder", p["id"])
        self.assertEqual((q["name"], q["root"], q["home"]), ("Fladder", os.path.join(self.drive, "04_Fladder"), 1))   # numbered on
        self.assertEqual(self.folders(q["root"]), ["01_audio", "02_edit", "03_export", "04_video"])
        self.assertTrue(os.path.isdir(os.path.join(q["root"], "04_video", "ai")))
        self.assertEqual([f for _, _, fs in os.walk(q["root"]) for f in fs], [])                 # folders only, no files
        self.assertEqual(sorted(os.listdir(self.tuv)), before)
        self.assertEqual(json.loads(q["layout"])["_like"]["name"], "Tuvstar")
        homes.learn(self.reda, q["id"])                                                         # the longer look keeps it
        self.assertEqual(json.loads(self.reda.db.project(q["id"])["layout"])["_like"]["map"]["new:video"], "04_video")
        clip = self.come(self.new("fladder teaser.mp4", base.MADE["exports"][0]))["fladder teaser.mp4"]
        self.assertEqual((clip.action, os.path.relpath(clip.dest, q["root"])), ("file", os.path.join("04_video", "fladder teaser.mp4")))
        with self.assertRaises(ValueError):
            self.reda.create_like("Fladder", p["id"])                                           # the name is taken
        os.makedirs(os.path.join(self.drive, "05_Pejl"))
        with self.assertRaises(ValueError):
            self.reda.create_like("Pejl", p["id"])                                              # so is the folder
        lib = self.reda.create_project("Library One", template="film")
        self.assertEqual(self.reda.create_like("Library Two", lib["id"])["template"], "film")

    def test_the_map_of_a_project(self):
        from reda import homes
        touch(os.path.join(self.tuv, "readme.txt"))
        touch(os.path.join(self.tuv, "01_audio", "theme.wav"))
        touch(os.path.join(self.tuv, "02_edit", "cut v2.prproj"))
        p = self.reda.adopt(self.tuv, name="Tuvstar")
        homes.learn(self.reda, p["id"])
        m = homes.structure(self.reda, self.reda.db.project(p["id"]))
        rows = {r["kind"]: (r["folder"], r["would"]) for r in m["rows"]}
        self.assertEqual((m["numbered"], m["example"], m["loose"]), (True, "01_audio", 1))
        self.assertEqual(rows["audio"], ("01_audio", ""))
        self.assertEqual((rows["video"], rows["image"], rows["doc"]), (("", "04_video"), ("", "05_images"), ("", "06_documents")))
        self.assertEqual(rows["project"][0], "02_edit")                                         # where its project file is
        self.assertEqual(self.folders(self.tuv), ["01_audio", "02_edit", "03_export"])           # reading makes nothing


if __name__ == "__main__":
    unittest.main(verbosity=2)
