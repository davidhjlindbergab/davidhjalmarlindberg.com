"""Ordna reads what is inside files and works out where they belong from that."""
from __future__ import annotations

import os
import sys
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fixtures  # noqa: E402
import test_reda as base  # noqa: E402

setUpModule = base.setUpModule

QUOTE = """Nordiska Köksskåp AB
Offert 2231

Datum: 2026-10-28
Köksluckor i ek, bänkskiva i granit och montering i lägenheten.
Totalt: 51 000 kr"""
ORDER = """Orderbekräftelse
Nordiska Köksskåp AB bekräftar beställningen av köksluckor i ek och bänkskiva i granit.
Leverans till lägenheten vecka 48."""
INVOICE = """Nordiska Köksskåp AB
Faktura 1041

Fakturadatum: 12 november 2026
Avser: Köksluckor i ek, bänkskiva i granit och montering i lägenheten
Moms 25 %: 9 700 kr
Att betala: 48 500 kr
Bankgiro 123-4567"""
OTHER_INVOICE = """Strömberg Elnät AB
Faktura 88213

Fakturadatum: 2 november 2026
Avser: Elnätsavgift oktober
Moms 25 %: 212 kr
Att betala: 1 060 kr
Bankgiro 555-1212"""


class Reads(unittest.TestCase):
    def setUp(self):
        import tempfile
        self.dir = tempfile.mkdtemp(dir=os.environ.get("REDA_TEST_DIR") or None)

    def test_it_reads_documents_and_says_what_they_are(self):
        from reda import content
        from reda.analyze import analyze
        fixtures.pdf(os.path.join(self.dir, "scan_0043.pdf"), INVOICE)
        fixtures.docx(os.path.join(self.dir, "untitled.docx"), QUOTE)
        with open(os.path.join(self.dir, "page.html"), "w", encoding="utf-8") as fh:
            fh.write("<html><style>p{}</style><body><h1>Boarding pass</h1><p>Booking reference K7QX2 "
                     "&amp; seat 14C, 4 Dec 2026</p></body></html>")
        a = analyze(os.path.join(self.dir, "scan_0043.pdf"))
        self.assertEqual(a.about["line"], "Invoice, from Nordiska Köksskåp AB, 2026-11-12, 48 500 kr")
        b = analyze(os.path.join(self.dir, "untitled.docx"))
        self.assertEqual((b.about["type"], b.about["party"], b.about["amount"]),
                         ("quote", "Nordiska Köksskåp AB", "51 000 kr"))
        c = analyze(os.path.join(self.dir, "page.html"))
        self.assertEqual((c.about["type"], c.about["date"]), ("ticket", "2026-12-04"))
        self.assertNotIn("p{}", c.text)
        # the reader Ordna falls back on when the Mac has nothing better
        with open(os.path.join(self.dir, "scan_0043.pdf"), "rb") as fh:
            own = content.pdf_text(fh.read())
        self.assertIn("Köksluckor i ek", own)
        self.assertIn("Att betala: 48 500 kr", own)

    def test_a_file_it_cannot_read_is_just_a_file(self):
        from reda.analyze import analyze
        for name, body in (("broken.pdf", b"%PDF-1.7 not really"), ("broken.docx", b"PK nope"), ("empty.txt", b"")):
            with open(os.path.join(self.dir, name), "wb") as fh:
                fh.write(body)
            a = analyze(os.path.join(self.dir, name))
            self.assertEqual((a.text, a.about.get("line")), ("", None))


class Understands(base.Case):
    def setUp(self):
        super().setUp()
        self.flat = self.reda.create_project("Flat Renovation", template="general")
        self.film = self.reda.create_project("Harbor Film", code="HARBOR", template="film")
        self.w = self.watcher()

    def put(self, name, text=None, urls=None, maker=None):
        path = os.path.join(self.incoming, name)
        if text is not None:
            (maker or (fixtures.pdf if name.endswith(".pdf") else fixtures.docx))(path, text)
        if urls:
            fixtures.origin(path, urls)
        self.arrive(name)
        return self.pump(self.w)

    def test_a_scan_with_a_meaningless_name_goes_where_its_contents_point(self):
        self.put("Flat Renovation - kitchen quote.docx", QUOTE)
        self.put("Flat Renovation order.docx", ORDER)
        done = self.put("scan_0043.pdf", INVOICE)                  # nothing in the name, no project open
        self.assertEqual([(d.action, d.project_name) for d in done], [("file", "Flat Renovation")])
        self.assertEqual(done[0].reason, "other files from Nordiska Köksskåp AB are in Flat Renovation")
        row = self.files(original_name="scan_0043.pdf")[0]
        self.assertIn("Invoice, from Nordiska Köksskåp AB", row["about"])
        # an invoice about something else entirely is not dragged along
        done = self.put("scan_0044.pdf", OTHER_INVOICE)
        self.assertEqual([d.action for d in done], ["leave"])

    def test_it_outvotes_the_project_you_have_open_only_when_it_is_sure(self):
        self.put("Flat Renovation - kitchen quote.docx", QUOTE)
        self.put("Flat Renovation order.docx", ORDER)
        books = self.reda.create_project("Bookkeeping 2026", template="general")
        self.reda.set_active(books["id"])
        done = self.put("scan_0043.pdf", INVOICE)
        self.assertEqual((done[0].project_name, done[0].guess), ("Flat Renovation", False))
        done = self.put("scan_0044.pdf", OTHER_INVOICE)            # no strong pull: the open project keeps it
        self.assertEqual((done[0].project_name, done[0].reason),
                         ("Bookkeeping 2026", "Bookkeeping 2026 is the active project"))

    def test_files_from_the_same_page_go_together(self):
        page = "https://wetransfer.com/downloads/8f3a9c21d7/a1b2c3"
        for n in ("harbor film - location stills 1.jpg", "harbor film - location stills 2.jpg"):
            src = os.path.join(self.incoming, os.path.basename(base.MADE["reference"]))
            with open(src, "rb") as a, open(os.path.join(self.incoming, n), "wb") as b:
                b.write(a.read() + n.encode())
            self.put(n, urls=["https://download.wetransfer.com/eu2/x/" + n.replace(" ", "_"), page])
        self.reda.set_active(None)
        n = "DSC_0193.jpg"
        src = os.path.join(self.incoming, os.path.basename(base.MADE["reference"]))
        with open(src, "rb") as a, open(os.path.join(self.incoming, n), "wb") as b:
            b.write(a.read() + n.encode())
        done = self.put(n, urls=["https://download.wetransfer.com/eu2/x/DSC_0193.jpg", page])
        self.assertEqual([(d.project_name, d.reason) for d in done],
                         [("Harbor Film", "it came from the same place as other files in Harbor Film")])

    def test_when_it_is_not_sure_it_says_where_the_file_might_belong(self):
        self.put("Flat Renovation - kitchen quote.docx", QUOTE)
        n = "kitchen moodboard.jpg"                                 # one shared word: a hint, not a decision
        src = os.path.join(self.incoming, os.path.basename(base.MADE["reference"]))
        with open(src, "rb") as a, open(os.path.join(self.incoming, n), "wb") as b:
            b.write(a.read() + b"x")
        self.arrive(n)
        done = self.pump(self.w)
        self.assertEqual((done[0].action, done[0].reason),
                         ("inbox", "Not sure. It could belong to Flat Renovation"))
        self.assertEqual([(h["name"], h["why"]) for h in done[0].hints],
                         [("Flat Renovation", "it mentions kitchen, like other files in Flat Renovation")])
        # ordinary words shared with a project's documents never file anything by themselves
        done = self.put("brev.pdf", "Hej! Leverans sker vecka 48 till lägenheten. Bifogad information enligt avtal.")
        self.assertEqual(done[0].action, "leave")

    def test_your_corrections_teach_it_and_untaught_the_wrong_project(self):
        books = self.reda.create_project("Bookkeeping 2026", template="general")
        self.reda.set_active(books["id"])
        self.put("scan_0001.pdf", OTHER_INVOICE)
        self.put("scan_0002.pdf", OTHER_INVOICE.replace("88213", "88377").replace("oktober", "november"))
        self.reda.set_active(self.flat["id"])
        done = self.put("scan_0043.pdf", INVOICE)                    # invoices go where invoices went
        self.assertEqual((done[0].project_name, done[0].reason),
                         ("Bookkeeping 2026", "that is where your invoices go"))
        self.reda.assign([done[0].file_id], self.flat["id"])         # no: this one is for the flat
        self.reda.set_active(None)
        done = self.put("scan_0051.pdf", INVOICE.replace("1041", "1077").replace("48 500", "12 300"))
        self.assertEqual((done[0].project_name, done[0].reason),
                         ("Flat Renovation", "other files from Nordiska Köksskåp AB are in Flat Renovation"))
        done = self.put("scan_0052.pdf", OTHER_INVOICE.replace("88213", "88901"))
        self.assertEqual(done[0].project_name, "Bookkeeping 2026")   # and the electricity bills still go to the books

    def test_a_clip_that_continues_another_joins_it(self):
        self.reda.set_active(self.film["id"])
        first = os.path.basename(base.MADE["clips"][0])
        self.arrive(first)
        self.pump(self.w)
        desert = self.reda.create_project("Desert Spot", template="film")
        self.reda.set_active(desert["id"])                           # you forgot to switch back
        nxt = "hf_20261121_090000_b0000009-0000-4000-8000-000000000009.mp4"
        fixtures.continuation(os.path.join(self.incoming, nxt), base.MADE["clips"][0])
        fixtures.origin(os.path.join(self.incoming, nxt), ["https://higgsfield.ai/"])
        self.arrive(nxt)
        done = self.pump(self.w)
        self.assertEqual(done[0].project_name, "Harbor Film")
        self.assertTrue(done[0].reason.startswith("it picks up where HARBOR_sh001_t01"), done[0].reason)

    def test_a_document_that_names_the_project_inside_goes_there(self):
        done = self.put("scan_0099.pdf", "Call sheet\nHarbor Film, Thursday 4 Dec 2026\nCrew call 07:00 at the pier")
        self.assertEqual([(d.project_name, d.reason) for d in done],
                         [("Harbor Film", "it mentions Harbor Film inside")])

    def test_torn_between_what_a_file_says_and_where_you_are_it_asks(self):
        self.put("Flat Renovation - kitchen quote.docx", QUOTE)
        self.reda.cfg.set("follow_files", True)
        self.arrive(os.path.basename(base.MADE["platform"][0]))      # two downloads named for Harbor:
        self.arrive(os.path.basename(base.MADE["voice"][0]))         # Ordna follows you there by itself
        self.pump(self.w)
        self.assertEqual(self.reda.cfg.get("active_project"), self.film["id"])
        n = "moodboard kitchen.jpg"
        src = os.path.join(self.incoming, os.path.basename(base.MADE["reference"]))
        with open(src, "rb") as a, open(os.path.join(self.incoming, n), "wb") as b:
            b.write(a.read() + b"x")
        self.arrive(n)
        done = self.pump(self.w)
        self.assertEqual((done[0].action, [h["name"] for h in done[0].hints]),
                         ("inbox", ["Flat Renovation", "Harbor Film"]))
        # had you chosen Harbor Film yourself, one shared word would not have been enough to ask
        self.reda.set_active(None)
        self.reda.set_active(self.film["id"])
        with open(src, "rb") as a, open(os.path.join(self.incoming, "kitchen wide.jpg"), "wb") as b:
            b.write(a.read() + b"y")
        self.arrive("kitchen wide.jpg")
        done = self.pump(self.w)
        self.assertEqual((done[0].action, done[0].project_name), ("file", "Harbor Film"))

    def test_being_followed_into_one_project_does_not_swallow_work_for_another(self):
        self.reda.cfg.set("follow_files", True)
        self.put("Flat Renovation - kitchen quote.docx", QUOTE)
        self.put("Flat Renovation order.docx", ORDER)
        self.assertEqual(self.reda.cfg.get("active_project"), self.flat["id"])     # Ordna followed you there
        first, second = (os.path.basename(s) for s in base.MADE["stills"][:2])
        self.arrive(first)                                    # its prompt is about a harbor
        done = self.pump(self.w)
        self.assertEqual((done[0].project_name, done[0].guess), ("Harbor Film", True))
        self.arrive(second)                                   # a lighthouse keeper: could be either
        done = self.pump(self.w)
        self.assertEqual((done[0].action, [h["name"] for h in done[0].hints]),
                         ("inbox", ["Harbor Film", "Flat Renovation"]))
        self.reda.assign([done[0].file_id], self.film["id"])  # one tap, and Ordna moves with you
        self.assertEqual(self.reda.cfg.get("active_project"), self.film["id"])
        self.arrive(os.path.basename(base.MADE["clips"][0]))  # a clip that starts on the first still
        done = self.pump(self.w)
        self.assertEqual(done[0].project_name, "Harbor Film")
        self.assertEqual({f["project_id"] for f in self.files(kind="image")}, {self.film["id"]})

    def test_a_search_for_one_project_leaves_everything_else_alone(self):
        from reda import rescue
        self.fill()                                                   # the whole synthetic mess
        before = set(os.listdir(self.downloads)) | set(os.listdir(self.desktop))
        opts = rescue.Options(min_age_minutes=1, scope=str(self.film["id"]), sweep_general=True, unzip=True)
        assets, _ = rescue.scan(self.reda, opts)
        plan = rescue.run(self.reda, assets, opts, real=False)
        self.assertEqual([g["name"] for g in plan["groups"]], ["Harbor Film"])          # one destination only
        done = rescue.run(self.reda, assets, opts, real=True)
        self.assertEqual(done["counts"]["moved"], plan["counts"]["moved"])
        self.assertGreater(done["counts"]["moved"], 5)
        self.assertEqual(sorted(os.listdir(self.lib)), ["Flat Renovation", "Harbor Film"])   # no holding folders made
        after = set(os.listdir(self.downloads)) | set(os.listdir(self.desktop))
        self.assertEqual(len(before - after), done["counts"]["moved"])
        for stays in ("Invoice 20391.pdf", "Some App Installer.dmg", "website-build.zip"):
            self.assertIn(stays, after)
        self.assertEqual({f["project_id"] for f in self.files()}, {self.film["id"]})
        reasons = {r["reason"] for r in done["left"]}
        self.assertIn("Screenshots and repeat downloads: not part of this plan", reasons)
        # "only project files": every project gets its own, the rest still stays put
        self.reda.undo_batch(done["batch"])
        opts = rescue.Options(min_age_minutes=1, scope="projects")
        assets, _ = rescue.scan(self.reda, opts)
        done = rescue.run(self.reda, assets, opts, real=True)
        self.assertEqual(sorted(os.listdir(self.lib)), ["Flat Renovation", "Harbor Film"])

    @unittest.skipIf(os.name == "nt", "the stand-in for the speech tool is a shell script")
    def test_it_listens_when_nothing_else_explains_a_sound(self):
        import stat
        bin_dir = os.path.join(self.root, "bin")                     # stands in for a speech model on this Mac
        os.makedirs(bin_dir)
        fake = os.path.join(bin_dir, "whisper")
        with open(fake, "w") as fh:
            fh.write("#!/bin/sh\nout=.\nwhile [ $# -gt 0 ]; do [ \"$1\" = --output_dir ] && out=$2; shift; done\n"
                     "echo 'The lighthouse keeper watches the harbor at dawn.' > \"$out/clip.txt\"\n")
        os.chmod(fake, os.stat(fake).st_mode | stat.S_IEXEC)
        old_path = os.environ["PATH"]
        os.environ["PATH"] = bin_dir + os.pathsep + old_path
        try:
            self.reda.cfg.set("listen", {"enabled": True})
            self.reda.refresh_vision()
            self.assertIsNotNone(self.reda.listener)
            self.reda.set_active(self.film["id"])
            for s in base.MADE["stills"][:2]:                         # prompts about a harbor and a lighthouse keeper
                self.arrive(os.path.basename(s))
            self.pump(self.w)
            self.reda.set_active(None)
            src = os.path.join(self.incoming, os.path.basename(base.MADE["music"]))
            with open(src, "rb") as a, open(os.path.join(self.incoming, "recording 14.mp3"), "wb") as b:
                b.write(a.read())
            self.arrive("recording 14.mp3")
            done = self.pump(self.w)
            self.assertEqual(done[0].project_name, "Harbor Film")
            row = self.files(original_name="recording 14.mp3")[0]
            self.assertIn("lighthouse keeper watches", row["about"])
        finally:
            os.environ["PATH"] = old_path

    def test_with_no_project_chosen_it_follows_what_you_are_working_on(self):
        self.reda.cfg.set("follow_files", True)
        self.arrive(os.path.basename(base.MADE["platform"][0]))      # named for Harbor
        self.arrive(os.path.basename(base.MADE["voice"][0]))         # named for Harbor
        self.pump(self.w)
        self.assertEqual(self.reda.cfg.get("active_project"), self.film["id"])
        self.arrive(os.path.basename(base.MADE["clips"][5]))         # says nothing about itself
        done = self.pump(self.w)
        self.assertEqual(done[0].project_name, "Harbor Film")


if __name__ == "__main__":
    unittest.main(verbosity=2)
