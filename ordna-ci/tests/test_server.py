"""The dashboard server must refuse anyone who is not the person at this Mac."""
from __future__ import annotations

import http.client
import json
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_reda as base  # noqa: E402

setUpModule = base.setUpModule


class Server(base.Case):
    def setUp(self):
        super().setUp()
        from reda.server import App
        self.reda.cfg.data["port"] = 7460
        self.app = App(self.reda, watch=False)
        self.app.start()
        self.host = "127.0.0.1:%d" % self.app.port
        self.cookie = "reda_session=" + self.app.token

    def tearDown(self):
        self.app.stop()
        super().tearDown()

    def call(self, method, path, body=None, headers=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.app.port, timeout=10)
        hdrs = {"Host": self.host}
        hdrs.update(headers or {})
        data = json.dumps(body).encode() if body is not None else None
        if data:
            hdrs.setdefault("Content-Type", "application/json")
        conn.request(method, path, body=data, headers=hdrs)
        res = conn.getresponse()
        raw = res.read()
        conn.close()
        return res.status, raw, dict(res.getheaders())

    def test_the_link_signs_this_browser_in_and_nothing_else_does(self):
        status, _, _ = self.call("GET", "/api/state")
        self.assertEqual(status, 403)                                   # no session
        status, _, _ = self.call("GET", "/?t=wrong")
        self.assertEqual(status, 403)
        status, _, headers = self.call("GET", "/?t=" + self.app.token)
        self.assertEqual(status, 303)
        self.assertIn("HttpOnly", headers["Set-Cookie"])
        self.assertIn("SameSite=Strict", headers["Set-Cookie"])
        status, raw, _ = self.call("GET", "/api/state", headers={"Cookie": self.cookie})
        self.assertEqual(status, 200)
        self.assertIn("projects", json.loads(raw))

    def test_another_site_cannot_drive_it(self):
        good = {"Cookie": self.cookie, "X-Ordna": "1"}
        # a page on another host name that resolves to this Mac (DNS rebinding)
        status, _, _ = self.call("GET", "/api/state", headers={"Host": "evil.example:%d" % self.app.port,
                                                               "Cookie": self.cookie})
        self.assertEqual(status, 403)
        # a form post from another site: cookie may ride along, the custom header cannot
        status, _, _ = self.call("POST", "/api/pause", {"paused": True}, {"Cookie": self.cookie})
        self.assertEqual(status, 403)
        status, _, _ = self.call("POST", "/api/pause", {"paused": True},
                                 dict(good, Origin="https://evil.example"))
        self.assertEqual(status, 403)
        self.assertFalse(self.reda.cfg.get("paused"))
        status, _, _ = self.call("POST", "/api/pause", {"paused": True}, good)
        self.assertEqual(status, 200)
        self.assertTrue(self.reda.cfg.get("paused"))

    def test_files_are_reached_by_id_never_by_path(self):
        good = {"Cookie": self.cookie, "X-Ordna": "1"}
        status, _, _ = self.call("GET", "/static/../engine.py", headers={"Cookie": self.cookie})
        self.assertEqual(status, 404)
        status, _, _ = self.call("GET", "/static/%2e%2e/%2e%2e/engine.py", headers={"Cookie": self.cookie})
        self.assertEqual(status, 404)
        status, raw, _ = self.call("POST", "/api/reveal", {"id": 99999, "path": "/etc/passwd"}, good)
        self.assertEqual(status, 400)
        status, _, _ = self.call("GET", "/api/thumb/99999", headers={"Cookie": self.cookie})
        self.assertEqual(status, 404)

    def test_the_whole_loop_through_the_api(self):
        good = {"Cookie": self.cookie, "X-Ordna": "1"}
        status, raw, _ = self.call("POST", "/api/project/new", {"name": "Harbor Film", "activate": True}, good)
        self.assertEqual(status, 200)
        pid = json.loads(raw)["id"]
        w = self.watcher()
        for c in base.MADE["clips"][:2]:
            self.arrive(os.path.basename(c))
        self.pump(w)
        state = json.loads(self.call("GET", "/api/state?since=-1", headers={"Cookie": self.cookie})[1])
        self.assertEqual((state["active"], state["counts"]["filed"], len(state["feed"])), (pid, 2, 2))
        shots = json.loads(self.call("GET", "/api/shots?project=%d" % pid, headers={"Cookie": self.cookie})[1])
        self.assertEqual([len(s["takes"]) for s in shots], [2])
        status, raw, headers = self.call("GET", "/api/thumb/%d" % state["feed"][0]["id"], headers={"Cookie": self.cookie})
        self.assertEqual((status, headers["Content-Type"], raw[:2]), (200, "image/jpeg", b"\xff\xd8"))
        found = json.loads(self.call("GET", "/api/files?q=hf_2026", headers={"Cookie": self.cookie})[1])
        self.assertEqual(found["total"], 2)                              # found by the name it arrived with
        status, raw, _ = self.call("POST", "/api/undo", {"file_id": state["feed"][0]["id"]}, good)
        self.assertEqual(json.loads(raw), {"ok": True})
        self.assertEqual(len(os.listdir(self.downloads)), 1)
        status, raw, _ = self.call("POST", "/api/project/new", {"name": "Harbor Film"}, good)
        self.assertEqual(status, 400)                                    # a clear refusal, not a crash
        self.assertIn("already", json.loads(raw)["error"])

    def waiting(self, names):
        """Pictures with a name of their own, arriving while no project is chosen."""
        still = os.path.join(self.incoming, os.path.basename(base.MADE["reference"]))
        for name in names:
            with open(still, "rb") as src, open(os.path.join(self.incoming, name), "wb") as dst:
                dst.write(src.read() + name.encode())                # same picture, not the same file
            self.arrive(name)

    def get(self, path):
        return json.loads(self.call("GET", path, headers={"Cookie": self.cookie})[1])

    def test_it_offers_a_project_when_waiting_files_share_a_name(self):
        good = {"Cookie": self.cookie, "X-Ordna": "1"}
        w = self.watcher()
        self.waiting(["Nordlys_poster_v1.jpg", "Nordlys_poster_v2.jpg"])
        self.pump(w)
        self.assertEqual(self.get("/api/state")["suggest"], [])           # two files are not a pattern yet
        self.waiting(["Nordlys teaser frame.jpg", "Kiruna_a.jpg", "Kiruna_b.jpg", "Kiruna_c.jpg"])
        self.pump(w)
        offered = self.get("/api/state")["suggest"]
        self.assertEqual(sorted((s["name"], s["count"]) for s in offered), [("Kiruna", 3), ("Nordlys", 3)])
        status, raw, _ = self.call("POST", "/api/suggest/accept", {"key": "nordlys"}, good)
        made = json.loads(raw)
        self.assertEqual((status, made["project"]["name"], made["moved"]), (200, "Nordlys", 3))
        self.call("POST", "/api/suggest/dismiss", {"key": "kiruna"}, good)
        state = self.get("/api/state")
        self.assertEqual((state["suggest"], state["active"], state["counts"]["inbox"]), ([], made["project"]["id"], 3))
        self.waiting(["Invoice 1.jpg", "Invoice 2.jpg", "Invoice 3.jpg"])     # an everyday word is no project
        self.reda.set_active(None)
        self.pump(w)
        self.assertEqual(self.get("/api/state")["suggest"], [])
        self.reda.set_active(made["project"]["id"])
        self.assertEqual({f["project_id"] for f in self.files(status="filed")}, {made["project"]["id"]})
        # and the next one with that name needs no help
        self.waiting(["Nordlys_poster_v3.jpg"])
        done = self.pump(w)
        self.assertEqual([d.project_name for d in done], ["Nordlys"])

    def test_setting_up_prepares_a_plan_and_moves_nothing(self):
        import time
        good = {"Cookie": self.cookie, "X-Ordna": "1"}
        self.reda.cfg.set("onboarded", False)
        self.fill()
        before = (sorted(os.listdir(self.downloads)), sorted(os.listdir(self.desktop)))
        status, _, _ = self.call("POST", "/api/onboard", {"project": "Harbor Film", "template": "film"}, good)
        self.assertEqual(status, 200)
        for _ in range(200):
            if self.get("/api/rescue")["state"] == "ready":
                break
            time.sleep(0.2)
        state = self.get("/api/state")
        plan, report = state["plan"], self.get("/api/rescue")["report"]
        self.assertGreater(plan["moved"], 8)                    # what it understands, into the project...
        self.assertEqual([g["name"] for g in report["groups"]], ["Harbor Film"])
        self.assertEqual((sorted(os.listdir(self.downloads)), sorted(os.listdir(self.desktop))), before)
        self.assertEqual(self.files(), [])
        groups = state["waiting"]                              # ...and the rest it asks about, a group at a time
        self.assertTrue(groups and all(g["found"] for g in groups))
        self.assertEqual((state["counts"]["groups"], state["counts"]["loose"]),
                         (len(groups), sum(g["count"] for g in groups)))
        self.assertEqual(state["settings"]["general_sweep_days"], 0)       # and nothing is tidied behind your back
        music = next(g for g in groups if "ES_Low Tide - Mira Voss.mp3" in g["names"])
        status, raw, _ = self.call("POST", "/api/loose/assign", {"project": state["projects"][0]["id"],
                                                                 "cluster": music["cluster"]}, good)
        self.assertEqual((status, json.loads(raw)["moved"]), (200, music["count"]))
        self.assertNotIn("ES_Low Tide - Mira Voss.mp3", os.listdir(self.downloads))
        for _ in range(200):                                   # the plan on show is worked out again by itself
            again = self.get("/api/state")
            if again.get("plan") and self.get("/api/rescue")["report"]["created"] > report["created"]:
                break
            time.sleep(0.2)
        self.assertGreater(self.get("/api/rescue")["report"]["created"], report["created"])

    def test_what_it_learned_is_listed_and_can_be_forgotten(self):
        good = {"Cookie": self.cookie, "X-Ordna": "1"}
        harbor = self.reda.create_project("Harbor Film")
        desert = self.reda.create_project("Desert Spot")
        self.reda.set_active(harbor["id"])
        w = self.watcher()
        self.waiting(["Invoice 1041.jpg", "Invoice 1042.jpg", "Invoice 1043.jpg"])
        self.pump(w)
        ids = [f["id"] for f in self.files()]
        self.call("POST", "/api/assign", {"ids": ids[:2], "project": desert["id"]}, good)
        learned = self.get("/api/learned")
        self.assertEqual([(l["kind"], l["value"], l["project"]) for l in learned], [("name", "invoice", "Desert Spot")])
        self.call("POST", "/api/learned/forget", {"key": learned[0]["key"], "project": desert["id"]}, good)
        self.assertEqual(self.get("/api/learned"), [])
        self.waiting(["Invoice 1044.jpg"])
        done = self.pump(w)
        self.assertEqual([d.project_name for d in done], ["Harbor Film"])

    def test_a_rescue_checks_first_and_leaves_a_list_of_every_move(self):
        import csv
        import time
        good = {"Cookie": self.cookie, "X-Ordna": "1"}
        self.reda.create_project("Harbor Film", code="HARBOR", template="film")
        self.fill()
        self.call("POST", "/api/rescue/scan", {"options": {"sweep_general": True, "min_age_minutes": 1}}, good)
        for _ in range(300):
            job = self.get("/api/rescue")
            if job["state"] == "ready":
                break
            time.sleep(0.2)
        plan = job["report"]
        self.assertEqual((plan["safety"]["ok"], plan["safety"]["same_disk"]), (True, True))
        every = [x for g in plan["groups"] for f in g["folders"] for x in f["examples"]]
        self.assertEqual(len(every), plan["counts"]["moved"])              # the plan names every file,
        self.assertTrue(all(x["why"] and x["at"] for x in every))           # where it is now, and why
        self.call("POST", "/api/rescue/apply", {}, good)
        for _ in range(300):
            job = self.get("/api/rescue")
            if job["state"] == "done":
                break
            time.sleep(0.2)
        log = os.path.expanduser(job["report"]["log"])
        with open(log, newline="", encoding="utf-8") as fh:
            rows = list(csv.reader(fh))
        self.assertEqual(rows[0], ["Was here", "Is now here", "Why"])
        self.assertEqual(len(rows) - 1, job["report"]["counts"]["moved"])
        self.assertTrue(all(os.path.exists(r[1]) and not os.path.exists(r[0]) for r in rows[1:]))

    # -- understanding, through the API ------------------------------------------------
    def paper(self, name, text):
        import fixtures
        import test_understanding as tu
        path = os.path.join(self.incoming, name)
        (fixtures.pdf if name.endswith(".pdf") else fixtures.docx)(path, getattr(tu, text, text))
        self.arrive(name)

    def test_search_the_way_you_would_say_it(self):
        flat = self.reda.create_project("Flat Renovation", template="general")
        self.reda.set_active(flat["id"])
        w = self.watcher()
        self.paper("Flat Renovation - kitchen quote.docx", "QUOTE")
        self.paper("scan_0043.pdf", "INVOICE")
        self.arrive(os.path.basename(base.MADE["clips"][5]))
        self.arrive(os.path.basename(base.MADE["music"]))
        self.pump(w)
        from urllib.parse import quote
        names = lambda q: sorted(f["was"] for f in self.get("/api/files?q=" + quote(q))["files"])  # noqa: E731
        self.assertEqual(names("fakturor"), ["scan_0043.pdf"])                       # by what it is
        self.assertEqual(names("pdf från nordiska"), ["scan_0043.pdf"])             # by type of file and a word inside
        self.assertEqual(names("köksluckor"), ["Flat Renovation - kitchen quote.docx", "scan_0043.pdf"])
        self.assertEqual(names("videos from higgsfield today"), [os.path.basename(base.MADE["clips"][5])])
        self.assertEqual(names("music yesterday"), [])
        self.assertEqual(names("quotes in flat renovation"), ["Flat Renovation - kitchen quote.docx"])
        found = self.get("/api/files?q=invoices+this+month+about+granit")
        self.assertEqual((found["total"], found["read"]), (1, ["this month", "invoices", "about granit"]))
        biggest = self.get("/api/files?q=biggest+files")["files"]
        self.assertEqual([f["size"] for f in biggest], sorted((f["size"] for f in biggest), reverse=True))

    def test_what_it_is_unsure_of_takes_one_tap(self):
        good = {"Cookie": self.cookie, "X-Ordna": "1"}
        flat = self.reda.create_project("Flat Renovation", template="general")
        w = self.watcher()
        self.paper("Flat Renovation - kitchen quote.docx", "QUOTE")
        self.paper("Flat Renovation order.docx", "ORDER")
        self.pump(w)
        still = os.path.join(self.incoming, os.path.basename(base.MADE["reference"]))
        with open(still, "rb") as a, open(os.path.join(self.incoming, "moodboard kitchen.jpg"), "wb") as b:
            b.write(a.read() + b"mood")
        self.arrive("moodboard kitchen.jpg")                                         # a hint, so it waits
        self.paper("kitchen.pdf", "Granit, två alternativ.")                         # a fair guess, so it is filed
        self.pump(w)
        glance = {f["was"]: f for f in self.get("/api/state")["glance"]}
        self.assertEqual(sorted(glance), ["kitchen.pdf", "moodboard kitchen.jpg"])
        waiting, guessed = glance["moodboard kitchen.jpg"], glance["kitchen.pdf"]
        self.assertEqual((waiting["status"], [h["name"] for h in waiting["hints"]]), ("inbox", ["Flat Renovation"]))
        self.assertEqual((guessed["project_id"], guessed["about"].get("guess")), (flat["id"], True))
        self.call("POST", "/api/assign", {"ids": [waiting["id"]], "project": waiting["hints"][0]["id"]}, good)
        self.call("POST", "/api/confirm", {"id": guessed["id"]}, good)
        self.assertEqual(self.get("/api/state")["glance"], [])
        self.assertEqual({f["project_id"] for f in self.files(status="filed")}, {flat["id"]})

    def test_the_optional_picture_model_stays_on_this_computer(self):
        import threading
        from http.server import BaseHTTPRequestHandler, HTTPServer
        asked = []

        class Model(BaseHTTPRequestHandler):                # stands in for a model server on this Mac
            def log_message(self, *a):
                pass

            def _send(self, body):
                raw = json.dumps(body).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

            def do_GET(self):
                self._send({"models": [{"name": "eyes:latest"}]})

            def do_POST(self):
                req = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                asked.append((req["model"], len(req["images"]), req["stream"]))
                self._send({"response": "An old lighthouse keeper standing on a foggy harbor pier at dawn."})
        model = HTTPServer(("127.0.0.1", 0), Model)
        threading.Thread(target=model.serve_forever, daemon=True).start()
        try:
            good = {"Cookie": self.cookie, "X-Ordna": "1"}
            status, raw, _ = self.call("POST", "/api/vision", {"enabled": True, "endpoint": "http://models.example.com:11434"}, good)
            self.assertEqual((status, self.reda.vision), (400, None))               # not this computer: refused
            status, raw, _ = self.call("POST", "/api/vision", {"enabled": True, "endpoint": "http://127.0.0.1:%d" % model.server_port}, good)
            self.assertEqual((status, json.loads(raw)["model"]), (200, "eyes:latest"))
            harbor = self.reda.create_project("Harbor Film", code="HARBOR", template="film")
            self.reda.set_active(harbor["id"])
            w = self.watcher()
            for s in base.MADE["stills"][:2]:                # their prompts: a harbor at dawn, a lighthouse keeper
                self.arrive(os.path.basename(s))
            self.pump(w)
            self.reda.set_active(None)
            clip = os.path.basename(base.MADE["clips"][5])    # a name that says nothing, a frame not seen before
            self.arrive(clip)
            done = self.pump(w)
            self.assertEqual((done[0].project_name, asked), ("Harbor Film", [("eyes:latest", 1, False)]))
            self.assertIn("like other files in Harbor Film", done[0].reason)
            self.assertEqual([f["was"] for f in self.get("/api/files?q=foggy+pier")["files"]], [clip])
        finally:
            model.shutdown()
            model.server_close()

    # -- the way it decides, and the folders projects live in --------------------------
    def new_rules(self):
        self.reda.cfg.data["context_filing"] = "similar"
        self.reda.cfg.data["undecided"] = "leave"

    def poll(self, path, until, tries=300):
        import time
        for _ in range(tries):
            got = self.get(path)
            if until(got):
                return got
            time.sleep(0.1)
        self.fail("%s never got there: %r" % (path, got))

    def test_waiting_files_are_asked_about_in_groups_and_it_shows_its_reasoning(self):
        self.new_rules()
        good = {"Cookie": self.cookie, "X-Ordna": "1"}
        harbor = self.reda.create_project("Harbor Film", code="HARBOR", template="film")
        self.reda.set_active(harbor["id"])
        w = self.watcher()
        for c in base.MADE["clips"][3:6]:
            self.arrive(os.path.basename(c))
        self.pump(w)
        state = self.get("/api/state")
        self.assertEqual((state["counts"]["filed"], state["counts"]["loose"], state["counts"]["groups"], state["mode"]),
                         (0, 3, 1, "similar"))
        group = state["waiting"][0]
        self.assertEqual((group["count"], group["from"], group["kind"], group["found"], len(group["thumbs"]),
                          [h["name"] for h in group["hints"]], group["where"].split("/")[-1]),
                         (3, "Higgsfield", "video", False, 3, ["Harbor Film"], "Downloads"))
        status, raw, headers = self.call("GET", "/api/lthumb/%d" % group["thumbs"][0], headers={"Cookie": self.cookie})
        self.assertEqual((status, headers["Content-Type"], raw[:2]), (200, "image/jpeg", b"\xff\xd8"))
        why = self.get("/api/explain?loose=%d" % group["ids"][0])
        self.assertEqual((why["read"][0], why["read"][1], why["decided"]),
                         (["Kind", "video, generated"], ["From", "Higgsfield"], "Not sure. It could belong to Harbor Film"))
        status, raw, _ = self.call("POST", "/api/loose/assign", {"project": harbor["id"], "cluster": group["cluster"]}, good)
        done = json.loads(raw)
        self.assertEqual((status, done["moved"], os.listdir(self.downloads)), (200, 3, []))
        state = self.get("/api/state")
        self.assertEqual((state["waiting"], state["counts"]["filed"]), ([], 3))
        why = self.get("/api/explain?id=%d" % state["feed"][0]["id"])
        self.assertEqual(why["decided"], "you chose it")
        status, raw, _ = self.call("POST", "/api/undo", {"batch": done["batch"]}, good)       # one answer, one undo
        self.assertEqual((json.loads(raw)["restored"], len(os.listdir(self.downloads))), (3, 3))
        self.assertEqual(self.call("GET", "/api/explain?loose=99999", headers={"Cookie": self.cookie})[0], 400)

    def test_a_project_in_the_folder_it_already_has_asks_how_to_name_a_new_folder(self):
        import shutil
        self.new_rules()
        good = {"Cookie": self.cookie, "X-Ordna": "1"}
        post = lambda path, body: (lambda r: (r[0], json.loads(r[1])))(self.call("POST", path, body, good))     # noqa: E731
        world = os.path.join(self.root, "world")
        drive = os.path.join(world, "Drive", "Projects")
        tuv = os.path.join(drive, "03_Tuvstar")
        for n in ("01_audio", "02_edit", "03_export"):
            os.makedirs(os.path.join(tuv, n))
        for n in ("01_Dinos", "02_Dolly"):
            os.makedirs(os.path.join(drive, n))
        self.app.find_roots = [("This Mac", world)]
        self.assertEqual(self.call("POST", "/api/project/folders", {"name": "Tuvstar"}, {"Cookie": self.cookie})[0], 403)
        status, found = post("/api/project/folders", {"name": "Tuvstar", "wide": True})
        self.assertEqual((status, [(f["shown"].split("/")[-1], f["folders"]) for f in found["found"]]),
                         (200, [("03_Tuvstar", ["01_audio", "02_edit", "03_export"])]))
        status, p = post("/api/adopt", {"path": found["found"][0]["path"], "name": "Tuvstar"})
        self.assertEqual((status, p["name"], p["home"]), (200, "Tuvstar", 1))
        self.poll("/api/projects", lambda r: r and not r[0]["learning"])
        w = self.watcher()
        shutil.copyfile(base.MADE["clips"][0], os.path.join(self.incoming, "tuvstar scene 01.mp4"))
        self.arrive("tuvstar scene 01.mp4")
        self.pump(w)
        group = next(g for g in self.get("/api/state")["waiting"] if g.get("ready"))
        ready = group["ready"]
        self.assertEqual((ready["name"], ready["new"], ready["style"], ready["plain"], ready["kind"]),
                         ("Tuvstar", True, "04_video", "Video", "video"))
        status, needs = post("/api/project/needs", {"project": p["id"], "ids": group["ids"]})
        self.assertEqual([(n["kind"], n["style"], n["files"]) for n in needs["needs"]], [("video", "04_video", 1)])
        m = self.get("/api/project/structure?id=%d" % p["id"])
        self.assertEqual((m["numbered"], m["example"], {r["kind"]: r["folder"] or r["would"] for r in m["rows"]}["video"]),
                         (True, "01_audio", "04_video"))
        self.assertEqual(post("/api/project/place", {"project": p["id"], "kind": "video", "folder": "../../etc"})[0], 400)
        status, said = post("/api/project/place", {"project": p["id"], "kind": "video", "folder": "04_video"})
        self.assertEqual((status, said["folder"], said["made"]), (200, "04_video", True))
        self.assertEqual(post("/api/project/needs", {"project": p["id"], "ids": group["ids"]})[1]["needs"], [])
        status, done = post("/api/loose/assign", {"project": p["id"], "cluster": self.get("/api/state")["waiting"][0]["cluster"]})
        self.assertEqual((status, done["moved"], os.listdir(os.path.join(tuv, "04_video"))), (200, 1, ["tuvstar scene 01.mp4"]))
        # a new project with the same folders, beside it, numbered on
        status, q = post("/api/project/new", {"name": "Fladder", "like": p["id"]})
        self.assertEqual((status, q["root"], sorted(os.listdir(q["root"]))),
                         (200, os.path.join(drive, "04_Fladder"), ["01_audio", "02_edit", "03_export", "04_video"]))
        self.assertEqual(post("/api/project/new", {"name": "Dolly", "like": p["id"]})[0], 400)       # 02_Dolly is its folder
        self.poll("/api/projects", lambda r: all(not x["learning"] for x in r))
        self.assertEqual(self.get("/api/project/structure?id=%d" % q["id"])["like"], "Tuvstar")
        self.assertEqual(self.call("GET", "/api/project/structure?id=99999", headers={"Cookie": self.cookie})[0], 404)
        said = post("/api/ask", {"q": "How is Tuvstar organised?"})[1]["text"]             # the octopus can say it too
        self.assertIn("numbered like 01_audio", said)
        self.assertIn("video in 04_video", said)
        self.assertIn("sound in 01_audio", said)
        self.assertIn("in my library", post("/api/ask", {"q": "which folders does Loose Ends have"})[1]["text"]
                      if post("/api/project/new", {"name": "Loose Ends"})[0] == 200 else "")

    def test_it_finds_project_folders_and_gets_to_know_the_one_you_add(self):
        import test_homes
        self.new_rules()
        good = {"Cookie": self.cookie, "X-Ordna": "1"}
        made = test_homes.build_world(self.root)
        self.app.find_roots = made["roots"]
        self.reda.cfg.set("onboarded", False)                  # still in the setup: no plan is made yet
        self.assertEqual(self.get("/api/find")["state"], "idle")
        self.call("POST", "/api/find/start", {}, good)
        found = self.poll("/api/find", lambda r: r["state"] == "done")["result"]
        self.assertEqual(sorted(f["name"] for f in found["found"]), ["Acme Spot", "Kitchen Job", "Nordlys Film", "reda"])
        nordlys = next(f for f in found["found"] if f["name"] == "Nordlys Film")
        self.call("POST", "/api/find/dismiss", {"path": made["kitchen"]}, good)
        status, raw, _ = self.call("POST", "/api/adopt", {"path": nordlys["path"], "template": nordlys["kind"]}, good)
        p = json.loads(raw)
        self.assertEqual((status, p["name"], p["home"]), (200, "Nordlys Film", 1))
        info = self.poll("/api/projects", lambda r: r and r[0]["inside"] == 10 and not r[0]["learning"] and r[0]["about"])[0]
        self.assertEqual((info["home"], info["connected"], info["kind"], info["root"].split("/")[-1]),
                         (True, True, "Film and video", "Nordlys Film"))
        self.assertTrue({"aurora", "abisko"} <= set(info["about"]), info["about"])
        self.assertTrue({"01_Footage", "02_Audio", "03_Stills", "Docs"} <= set(info["places"]), info["places"])
        self.assertEqual(sorted(f["name"] for f in self.get("/api/find")["result"]["found"]), ["Acme Spot", "reda"])
        state = self.get("/api/state")
        # set up as a person would have, the next folder you add also gets a plan for the loose files that are its own
        self.reda.cfg.set("onboarded", True)
        import shutil
        shutil.copyfile(base.MADE["reference"], os.path.join(self.downloads, "Acme Spot moodboard.jpg"))
        os.utime(os.path.join(self.downloads, "Acme Spot moodboard.jpg"), (1.7e9, 1.7e9))
        acme = next(f for f in found["found"] if f["name"] == "Acme Spot")
        self.call("POST", "/api/adopt", {"path": acme["path"], "template": acme["kind"]}, good)
        job = self.poll("/api/rescue", lambda r: r["state"] == "ready")
        self.assertEqual(job["options"], {"scope": str(self.reda.db.one("SELECT id FROM projects WHERE name='Acme Spot'")["id"])})
        moving = [(g["name"], g["root"].split("/")[-1], [x["from"] for f in g["folders"] for x in f["examples"]]) for g in job["report"]["groups"]]
        self.assertEqual(moving, [("Acme Spot", "Acme Spot", ["Acme Spot moodboard.jpg"])])
        self.assertIn("Acme Spot moodboard.jpg", os.listdir(self.downloads))            # a plan, nothing more
        self.assertEqual([(q["name"], q["home"], q["connected"]) for q in state["projects"]], [("Nordlys Film", True, True)])
        status, raw, _ = self.call("POST", "/api/adopt", {"path": self.downloads}, good)
        self.assertEqual((status, json.loads(raw)["error"]),
                         (400, "Ordna watches that folder for new files. Choose the project's own folder."))

    def test_a_reasoning_model_on_this_mac_may_place_what_nothing_else_explains(self):
        import threading
        from http.server import BaseHTTPRequestHandler, HTTPServer
        self.new_rules()
        asked, answers = [], [
            '{"project": "Harbor Film", "confidence": 0.9, "reason": "A lighthouse belongs in a film about a harbor."}',
            '{"project": "Moon Base", "confidence": 0.95, "reason": "It looks like the moon."}',
            'Sure! Here you go: {"project": "desert spot", "confidence": 0.4, "reason": "Sand, perhaps."} Hope it helps.']

        class Model(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def _send(self, body):
                raw = json.dumps(body).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

            def do_GET(self):
                self._send({"models": [{"name": "nomic-embed-text:latest"}, {"name": "thinker:latest"}]})

            def do_POST(self):
                req = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                asked.append(req)
                self._send({"response": answers[len(asked) - 1]})
        model = HTTPServer(("127.0.0.1", 0), Model)
        threading.Thread(target=model.serve_forever, daemon=True).start()
        try:
            good = {"Cookie": self.cookie, "X-Ordna": "1"}
            self.reda.cfg.set("vision", {"enabled": False, "endpoint": "http://models.example.com:11434"})
            status, raw, _ = self.call("POST", "/api/brain", {"enabled": True}, good)
            self.assertEqual((json.loads(raw)["reachable"], self.reda.brain), (False, None))    # not this computer: never asked
            self.reda.cfg.set("vision", {"enabled": False, "endpoint": "http://127.0.0.1:%d" % model.server_port})
            status, raw, _ = self.call("POST", "/api/brain", {"enabled": True}, good)
            self.assertEqual(json.loads(raw), {"enabled": True, "reachable": True, "model": "thinker:latest"})
            self.reda.create_project("Harbor Film", code="HARBOR", template="film")
            self.reda.create_project("Desert Spot", template="film")
            w = self.watcher()
            names = ["lighthouse-reference-04.jpg", "untitled-12.jpg", "export_0044.jpg"]
            done = []
            for name in names:
                if name != names[0]:
                    with open(base.MADE["reference"], "rb") as a, open(os.path.join(self.incoming, name), "wb") as b:
                        b.write(a.read() + name.encode())
                self.arrive(name)
                done += self.pump(w)
            self.assertEqual((done[0].project_name, done[0].guess, done[0].reason), (
                "Harbor Film", True, "the AI model on this Mac read it that way: A lighthouse belongs in a film about a harbor"))
            self.assertEqual((done[1].action, done[1].hints), ("leave", []))               # a project that does not exist
            self.assertEqual((done[2].action, [(h["name"], h["why"]) for h in done[2].hints]),
                             ("leave", [("Desert Spot", "the AI model on this Mac suggests it: Sand, perhaps.")]))
            first = asked[0]
            self.assertEqual((first["model"], first["format"], first["stream"]), ("thinker:latest", "json", False))
            self.assertIn("- Name: lighthouse-reference-04.jpg", first["prompt"])
            self.assertIn('"Harbor Film" (Film and video)', first["prompt"])
            self.assertEqual(self.get("/api/state")["brain"], {"enabled": True, "model": "thinker:latest"})
        finally:
            model.shutdown()
            model.server_close()


class Upgrading(base.Case):
    def test_the_tidy_an_older_version_switched_on_is_off_and_can_be_put_back(self):
        import time
        from reda import rescue
        from reda.config import Config
        from reda.server import App
        with open(os.path.join(self.incoming, "Manual.pdf"), "wb") as fh:
            fh.write(b"%PDF-1.4 manual")
        w = self.watcher()
        self.reda.cfg.data["context_filing"], self.reda.cfg.data["undecided"] = "similar", "leave"
        self.arrive("Manual.pdf")
        self.pump(w)
        long_ago = time.time() - 40 * 86400
        os.utime(os.path.join(self.downloads, "Manual.pdf"), (long_ago, long_ago))
        self.reda.db.run("UPDATE loose SET seen=?, mtime=?", (long_ago, long_ago))
        self.assertEqual((rescue.sweep(self.reda, 30), os.listdir(self.downloads)), (1, []))     # as the old version did
        with open(self.reda.cfg.path, encoding="utf-8") as fh:
            stored = json.load(fh)
        stored.pop("rules", None)
        stored["general_sweep_days"] = 30                      # what its set-up sheet left behind
        with open(self.reda.cfg.path, "w", encoding="utf-8") as fh:
            json.dump(stored, fh)
        cfg = Config()
        self.assertEqual((cfg.get("general_sweep_days"), cfg.get("tidy_was")), (0, 30))
        self.reda.cfg.load()
        # and what it filed only because a project was active is believed half as much, until you say it was right
        from reda.engine import Reda
        blick = self.reda.create_project("Blick", template="general")
        self.reda.cfg.data["context_filing"] = "always"
        self.reda.set_active(blick["id"])
        fixtures_zip = os.path.join(self.incoming, "Ordna-0.4.0.zip")
        __import__("fixtures").code_zip(fixtures_zip)
        self.arrive("Ordna-0.4.0.zip")
        done = self.pump(w)
        self.assertEqual((done[0].project_name, done[0].reason), ("Blick", "Blick is the active project"))
        before = self.reda.mind.count(blick["id"], "w:reda")
        self.reda.cfg.set("lessons", 4)
        self.reda.close()
        self.reda = Reda(self.reda.cfg)
        row = self.files(status="filed")[0]
        self.assertEqual((json.loads(row["about"])["guess"], row["confidence"], os.path.exists(row["path"])), (True, 0.78, True))
        self.assertEqual(self.reda.mind.count(blick["id"], "w:reda"), before / 2)
        self.reda.cfg.data["port"] = 7470
        app = App(self.reda, watch=False)
        app.start()
        try:
            self.assertEqual(app.state(-1)["tidied"], {"files": 1, "days": 30})
            self.assertEqual(app.post("/api/tidied", {"action": "back"}), {"restored": 1})
            self.assertEqual((os.listdir(self.downloads), "tidied" in app.state(-1)), (["Manual.pdf"], False))
        finally:
            app.stop()


class OneCopy(base.Case):
    """Two copies would both file the same new files, so only one may run."""

    def run_copy(self, *more):
        import subprocess
        import sys
        here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        return subprocess.Popen([sys.executable, "-m", "reda", "start", "--no-open"] + list(more), cwd=here,
                                env=dict(os.environ, REDA_HOME=self.reda.cfg.home), stdout=subprocess.PIPE,
                                stderr=subprocess.STDOUT, text=True)

    def test_a_second_copy_will_not_start_unless_it_replaces_the_first(self):
        import shutil
        import time
        from reda.server import running_copies
        if not shutil.which("lsof"):
            self.skipTest("lsof is needed to find the copy to stop")
        self.reda.cfg.set("port", 7480)
        first = self.run_copy()
        second = third = None
        try:
            for _ in range(100):
                if running_copies(self.reda.cfg):
                    break
                time.sleep(0.1)
            copies = running_copies(self.reda.cfg)
            self.assertEqual([c["port"] for c in copies], [7480])
            second = self.run_copy()
            said = second.communicate(timeout=30)[0]
            self.assertEqual(second.returncode, 1)
            self.assertIn("Ordna is already running", said)
            self.assertIsNone(first.poll())                        # the first one is untouched
            third = self.run_copy("--replace")
            for _ in range(150):
                if first.poll() is not None and running_copies(self.reda.cfg):
                    break
                time.sleep(0.1)
            self.assertIsNotNone(first.poll())                     # stopped,
            self.assertEqual(len(running_copies(self.reda.cfg)), 1)      # and exactly one copy runs
            self.assertIsNone(third.poll())
        finally:
            for proc in (first, second, third):
                if proc and proc.poll() is None:
                    proc.terminate()
                    proc.wait(timeout=10)
                if proc and proc.stdout:
                    proc.stdout.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
