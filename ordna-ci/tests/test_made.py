"""How a picture, a clip or a sound was made, read from the file itself: Midjourney's text, Higgsfield's job, Stable
Diffusion's parameters, and the Content Credentials that ChatGPT, ElevenLabs, Suno, Topaz and others sign with.
The files here are made by hand in the shapes found in a real Downloads folder."""
from __future__ import annotations

import json
import os
import struct
import sys
import zlib

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_reda as base  # noqa: E402
import test_safety  # noqa: E402

setUpModule = base.setUpModule

JOB = "1ef95a0b-1130-48ee-9aaa-0123456789ab"
GENERATED = "http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"
COMPOSITE = "http://cv.iptc.org/newscodes/digitalsourcetype/compositeWithTrainedAlgorithmicMedia"


# ---------------------------------------------------------------------------------------------- making the files
def cbor(v):
    def head(major, n):
        if n < 24:
            return bytes([major << 5 | n])
        if n < 256:
            return bytes([major << 5 | 24, n])
        if n < 65536:
            return bytes([major << 5 | 25]) + struct.pack(">H", n)
        return bytes([major << 5 | 26]) + struct.pack(">I", n)
    if isinstance(v, str):
        b = v.encode()
        return head(3, len(b)) + b
    if isinstance(v, bytes):
        return head(2, len(v)) + v
    if isinstance(v, list):
        return head(4, len(v)) + b"".join(cbor(x) for x in v)
    if isinstance(v, dict):
        return head(5, len(v)) + b"".join(cbor(k) + cbor(x) for k, x in v.items())
    raise TypeError(v)


def box(kind, body):
    return struct.pack(">I4s", len(body) + 8, kind) + body


def manifest(generator=None, info=None, agent=None, source=None, thumbnail=0):
    """Content Credentials the way c2pa-rs writes them: boxes in boxes, each claim a CBOR map."""
    claim = {"dc:format": "image/png"}
    if generator:
        claim["claim_generator"] = generator
    if info:
        claim["claim_generator_info"] = [{"name": n, "version": v} if v else {"name": n} for n, v in info]
    action = {"action": "c2pa.created"}
    if agent:
        action["softwareAgent"] = {"name": agent[0], "version": agent[1]} if isinstance(agent, tuple) else agent
    if source:
        action["digitalSourceType"] = source
    label = lambda text: box(b"jumd", bytes.fromhex("6332706100110010800000aa00389b71") + b"\x03" + text.encode() + b"\0")
    parts = [box(b"jumb", label("c2pa.thumbnail.claim.jpeg") + box(b"bfdb", b"\0image/jpeg\0") + box(b"bidb", b"\xff\xd8" + b"\x11" * thumbnail))] if thumbnail else []
    parts += [box(b"jumb", label("c2pa.actions.v2") + box(b"cbor", cbor({"actions": [action]}))), box(b"jumb", label("c2pa.claim.v2") + box(b"cbor", cbor(claim)))]
    return box(b"jumb", label("c2pa") + box(b"jumb", label("urn:c2pa:made-up") + b"".join(parts)))


def png(path, texts=(), c2pa=b"", itxt=()):
    def chunk(kind, body):
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body) & 0xFFFFFFFF)
    rows = b"".join(b"\x00" + bytes([40, 30, 90]) * 8 for _ in range(8))
    out = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 8, 8, 8, 2, 0, 0, 0))
    for k, v in texts:
        out += chunk(b"tEXt", k.encode("latin-1") + b"\0" + v.encode("latin-1"))
    for k, v in itxt:
        out += chunk(b"iTXt", k.encode() + b"\0\0\0\0\0" + v.encode("utf-8"))
    if c2pa:
        out += chunk(b"caBX", c2pa)
    out += chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b"")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as fh:
        fh.write(out)
    return os.path.basename(path)


def write(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as fh:
        fh.write(data)
    return os.path.basename(path)


def mp4(path, c2pa=b"", at_end=True):
    ftyp, moov, mdat = box(b"ftyp", b"isom\0\0\x02\0isomiso2mp41"), box(b"moov", box(b"mvhd", b"\0" * 100)), box(b"mdat", b"\0" * 4000)
    sign = box(b"uuid", bytes.fromhex("d8fec3d61b0e483c92975828877ec481") + b"\0\0\0\0manifest\0" + b"\0" * 8 + c2pa) if c2pa else b""
    return write(path, ftyp + (b"" if at_end else sign) + moov + mdat + (sign if at_end else b""))


XMP_MJ = ('<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>\n<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="XMP Core 4.4.0-Exiv2">\n <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">\n'
          '  <rdf:Description rdf:about="" xmlns:iptcExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" iptcExt:DigImageGUID="%s" iptcExt:DigitalSourceType="%s"/>\n </rdf:RDF>\n</x:xmpmeta>' % (JOB, GENERATED))
MJ_TEXT = "https://s.mj.run/Xl4w_7v2x_s Harbor at dawn, fishing boats in fog, 35mm film still --profile 7wh246l --v 8.1 Job ID: " + JOB


class Reading(test_safety.Case):
    def setUp(self):
        super().setUp()
        from reda import made
        self.made = made
        self.dir = os.path.join(self.root, "made")

    def at(self, name):
        return os.path.join(self.dir, name)

    def test_midjourney_writes_the_prompt_its_parameters_and_the_job_into_the_picture(self):
        png(self.at("a.png"), texts=[("Description", MJ_TEXT), ("Author", "davidhjlindberg"), ("Creation Time", "Thu, 15 Oct 2026 08:44:28 GMT")], itxt=[("XML:com.adobe.xmp", XMP_MJ)])
        got = self.made.read(self.at("a.png"), ".png")
        self.assertEqual(got, {"tool": "midjourney", "prompt": "Harbor at dawn, fishing boats in fog, 35mm film still", "job": JOB, "model": "v8.1",
                               "user": "davidhjlindberg", "by": "text", "ai": "generated"})
        for junk in ("s.mj.run", "--profile", "7wh246l", "Job ID"):                     # none of it is part of the prompt
            self.assertNotIn(junk, got["prompt"])
        png(self.at("b.png"), texts=[("Description", "https://s.mj.run/abc --v 7 --ar 16:9 Job ID: " + JOB)])
        only = self.made.read(self.at("b.png"), ".png")                                # pictures and parameters only
        self.assertEqual((only["tool"], only["job"], only.get("prompt", "")), ("midjourney", JOB, ""))
        png(self.at("c.png"), texts=[("Description", "A photo of our house, taken in June.")])
        self.assertEqual(self.made.read(self.at("c.png"), ".png"), {})                 # any other description is left alone

    def test_higgsfield_and_stable_diffusion_and_comfyui_say_it_in_text_too(self):
        png(self.at("h.png"), texts=[("hf-job-id", "248a989e-0569-42d9-b301-d00702b5d7bb")])
        self.assertEqual(self.made.read(self.at("h.png"), ".png"), {"tool": "higgsfield", "job": "248a989e-0569-42d9-b301-d00702b5d7bb", "by": "text"})
        png(self.at("s.png"), texts=[("parameters", "portrait of an old sailor, weathered face\nNegative prompt: blurry, lowres\nSteps: 30, Sampler: Euler a, Seed: 12, Model: dreamshaper_8, Size: 512x768")])
        self.assertEqual(self.made.read(self.at("s.png"), ".png"), {"tool": "sdwebui", "prompt": "portrait of an old sailor, weathered face", "model": "dreamshaper_8", "by": "text"})
        graph = {"3": {"class_type": "KSampler", "inputs": {"seed": 5}}, "4": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": "sd_xl_base_1.0.safetensors"}},
                 "6": {"class_type": "CLIPTextEncode", "inputs": {"text": "a lighthouse in a storm, oil painting, dramatic sky"}}, "7": {"class_type": "CLIPTextEncode", "inputs": {"text": "blurry"}}}
        png(self.at("c.png"), texts=[("prompt", json.dumps(graph)), ("workflow", "{}")])
        self.assertEqual(self.made.read(self.at("c.png"), ".png"), {"tool": "comfyui", "prompt": "a lighthouse in a storm, oil painting, dramatic sky", "model": "sd_xl_base_1.0", "by": "text"})

    def test_content_credentials_name_the_tool_in_every_kind_of_file(self):
        gpt = manifest(info=[("OpenAI Media Service API", "")], agent=("gpt-image", "2.0"), source=GENERATED, thumbnail=70000)
        png(self.at("image.png"), c2pa=gpt)
        self.assertEqual(self.made.read(self.at("image.png"), ".png"), {"tool": "chatgpt", "model": "gpt-image-2.0", "ai": "generated", "by": "credentials",
                                                                         "names": ["gpt-image 2.0", "OpenAI Media Service API"]})
        clip = manifest(info=[("c2pa-rs", "0.78.4")], agent=("BytePlus_ModelArk", "1.0.0"), source=GENERATED)
        for name, at_end in (("end.mp4", True), ("start.mp4", False)):                  # wherever in the file the signature is
            mp4(self.at(name), clip, at_end)
            got = self.made.read(self.at(name), ".mp4")
            self.assertEqual((got["tool"], got["ai"], got["names"]), ("byteplus", "generated", ["BytePlus_ModelArk 1.0.0"]))
        mp4(self.at("hf.mov"), manifest(info=[("Higgsfield AI", "0.1.0"), ("c2pa-rs", "0.78.4")], agent=("BytePlus_ModelArk", "1.0.0"), source=GENERATED))
        self.assertEqual(self.made.read(self.at("hf.mov"), ".mov")["tool"], "higgsfield")            # the app wins over the platform behind it
        voice = manifest(generator="ElevenLabs", source=GENERATED)
        body = b"\0\0\0\0\0\0GEOB" + b"application/x-c2pa-manifest-store\0c2pa\0" + voice
        write(self.at("line.mp3"), b"ID3\x04\0\0" + bytes([len(body) >> 21 & 127, len(body) >> 14 & 127, len(body) >> 7 & 127, len(body) & 127]) + body + b"\xff\xfb" + b"\0" * 400)
        self.assertEqual((self.made.read(self.at("line.mp3"), ".mp3")["tool"], self.made.read(self.at("line.mp3"), ".mp3")["by"]), ("elevenlabs", "credentials"))
        song = manifest(generator="Suno chirp-hawk-t1", source=GENERATED)
        fmt = b"fmt " + struct.pack("<IHHIIHH", 16, 1, 1, 8000, 16000, 2, 16) + b"data" + struct.pack("<I", 9) + b"\0" * 10       # an odd-sized chunk before it
        write(self.at("song.wav"), b"RIFF" + struct.pack("<I", 4 + len(fmt) + 8 + len(song)) + b"WAVE" + fmt + b"C2PA" + struct.pack("<I", len(song)) + song)
        got = self.made.read(self.at("song.wav"), ".wav")
        self.assertEqual((got["tool"], got["model"]), ("suno", "chirp-hawk-t1"))
        jp = manifest(info=[("Topaz Labs", "1.0.0")], source=COMPOSITE)
        app11 = lambda seq, data: b"\xff\xeb" + struct.pack(">H", len(data) + 10) + b"JP\0\x01" + struct.pack(">I", seq) + data
        write(self.at("big.jpg"), b"\xff\xd8" + app11(1, jp[:120]) + app11(2, jp[120:]) + b"\xff\xdb\0\x04\0\0\xff\xda\0\x02" + b"\0" * 50 + b"\xff\xd9")
        got = self.made.read(self.at("big.jpg"), ".jpg")
        self.assertEqual((got["tool"], got["ai"]), ("topaz", "composite"))             # an upscaler is named even for an edit

    def test_an_edit_made_with_a_generative_tool_is_not_called_generated_by_it(self):
        png(self.at("shot.png"), c2pa=manifest(generator="Adobe_Photoshop/25.0.0 adobe_c2pa/0.7.6 c2pa-rs/0.25.2", info=[("Adobe Photoshop", "25.0.0")], agent="Adobe Firefly", source=COMPOSITE))
        got = self.made.read(self.at("shot.png"), ".png")
        self.assertEqual((got.get("tool"), got["ai"]), (None, "composite"))
        self.assertEqual(self.made.line(got), "Edited with Adobe Firefly, Adobe Photoshop 25.0.0, Adobe_Photoshop/25.0.0 adobe_c2pa/0.7.6 c2pa-rs/0.25.2, by its Content Credentials.")
        png(self.at("photo.png"), c2pa=manifest(info=[("Leica M11", "2.0")]))            # a camera signs too: nothing generated about it
        cam = self.made.read(self.at("photo.png"), ".png")
        self.assertEqual((cam.get("tool"), cam.get("ai"), self.made.line(cam)), (None, None, "Its Content Credentials name Leica M11 2.0."))

    def test_a_file_that_says_nothing_or_is_broken_says_nothing(self):
        png(self.at("plain.png"))
        write(self.at("cut.png"), open(self.at("plain.png"), "rb").read()[:30])
        write(self.at("not.png"), b"this is not a png at all")
        write(self.at("empty.mp4"), b"")
        write(self.at("odd.mp4"), b"\0\0\0\x01uuid" + b"\xff" * 30)
        write(self.at("loop.mp4"), box(b"ftyp", b"isom") + b"\0\0\0\0free")
        write(self.at("x.wav"), b"RIFF\xff\xff\xff\xffWAVE" + b"C2PA\xff\xff\xff\x7f" + b"junk")
        write(self.at("x.mp3"), b"ID3\x04\0\0\x7f\x7f\x7f\x7f" + b"c2pa \x74claim_generator_info\x9f\x9f\x9f\x9f")
        png(self.at("liar.png"), c2pa=b"jumb c2pa \x74claim_generator_info" + b"\x81" * 40 + b"\x6dsoftwareAgent\x7b\xff\xff\xff\xff\xff\xff\xff\xffabc")
        for name in ("plain.png", "cut.png", "not.png", "empty.mp4", "odd.mp4", "loop.mp4", "x.wav", "x.mp3", "liar.png", "missing.png"):
            self.assertEqual(self.made.read(self.at(name), os.path.splitext(name)[1]), {}, name)
        self.assertEqual(self.made.read(self.at("plain.png"), ".txt"), {})

    def test_a_file_made_to_keep_ordna_busy_is_given_up_on(self):
        import time
        nest = b"\x9a\x00\x00\x0f\xa0" + (b"\x98\xff" + b"\x01" * 255) * 3900            # a list of 4,000 lists of 255 numbers
        blob = b"jumb c2pa " + (b"\x74claim_generator_info" + nest) * 3 + b"\x6dsoftwareAgent" + nest
        png(self.at("busy.png"), c2pa=blob[:3_900_000])
        began = time.time()
        self.assertEqual(self.made.read(self.at("busy.png"), ".png"), {})
        self.assertLess(time.time() - began, 2.0)
        graph = {str(n): {"class_type": "CLIPTextEncode", "inputs": {"text": "word " * 40}} for n in range(900)}       # a long ComfyUI graph is still read
        graph["x"] = {"class_type": "CLIPTextEncode", "inputs": {"text": "the one prompt that is longest of them all, " + "very " * 60 + "long"}}
        png(self.at("graph.png"), texts=[("prompt", json.dumps(graph))])
        self.assertTrue(self.made.read(self.at("graph.png"), ".png")["prompt"].startswith("the one prompt that is longest"))

    def test_nothing_a_file_holds_can_cost_more_than_a_little(self):
        import time
        import tracemalloc
        bomb = b"Description\0\0" + zlib.compress(b"\0" * 300_000_000, 9)                   # 290 KB that claim to be 300 MB
        def chunk(kind, body):
            return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body) & 0xFFFFFFFF)
        head = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 8, 8, 8, 2, 0, 0, 0))
        write(self.at("bomb.png"), head + chunk(b"zTXt", bomb) * 20 + chunk(b"iTXt", b"XML:com.adobe.xmp\0\x01\0\0\0" + bomb.split(b"\0\0", 1)[1]) + chunk(b"IEND", b""))
        tracemalloc.start()
        began = time.time()
        self.assertEqual(self.made.read(self.at("bomb.png"), ".png"), {})
        peak = tracemalloc.get_traced_memory()[1]
        tracemalloc.stop()
        self.assertLess(time.time() - began, 3.0)
        self.assertLess(peak, 20_000_000)
        slow = "<x:xmpmeta>" + "<dc:description><rdf:li>" * 2700                           # no closing tag: once this took minutes
        began = time.time()
        self.assertEqual(self.made.xmp_says(slow), {})
        self.assertEqual(self.made.midjourney(" " * 20000 + "Job ID: nothing"), {})
        self.assertLess(time.time() - began, 1.0)
        self.assertEqual(self.made.xmp_says('<dc:description><rdf:Alt><rdf:li xml:lang="x-default">a boat at dawn</rdf:li></rdf:Alt></dc:description> DigitalSourceType="%s"' % GENERATED),
                         {"ai": "generated", "description": "a boat at dawn"})
        sparse = self.at("short-box.mp4")                                                 # a box shorter than its own name, in a file of 300 MB
        write(sparse, box(b"ftyp", b"isom") + struct.pack(">I4s", 8 + 15, b"uuid") + bytes.fromhex("d8fec3d61b0e483c92975828877ec481"))
        with open(sparse, "r+b") as fh:
            fh.truncate(300_000_000)
        tracemalloc.start()
        self.assertEqual(self.made.read(sparse, ".mp4"), {})
        peak = tracemalloc.get_traced_memory()[1]
        tracemalloc.stop()
        self.assertLess(peak, 20_000_000)

    def test_the_sentence_for_why(self):
        line = self.made.line
        self.assertEqual(line({"tool": "chatgpt", "model": "gpt-image-2.0", "by": "credentials", "ai": "generated"}), "Made with ChatGPT (gpt-image-2.0), by its Content Credentials.")
        self.assertEqual(line({"tool": "midjourney", "model": "v8.1", "by": "text"}), "Made with Midjourney (v8.1), by the text kept inside it.")
        self.assertEqual(line({"tool": "topaz", "by": "credentials", "ai": "composite"}), "Upscaled with Topaz, by its Content Credentials.")
        self.assertEqual(line({"ai": "generated"}), "Generated, by the text kept inside it.")
        self.assertEqual((line({}), line({"job": "x"})), ("", ""))


class InOrdna(test_safety.Case):
    """What the reading changes once it is part of how Ordna looks at a file."""

    def drop(self, name, **kw):
        return png(os.path.join(self.incoming, name), **kw)

    def look(self, name):
        from reda.analyze import analyze
        return analyze(os.path.join(self.incoming, name))

    def test_a_renamed_midjourney_picture_is_still_midjourneys_and_keeps_its_job(self):
        a = self.look(self.drop("download.png", texts=[("Description", MJ_TEXT), ("Author", "davidhjlindberg")], itxt=[("XML:com.adobe.xmp", XMP_MJ)]))
        self.assertEqual((a.src.id, a.src.label, a.src.category, a.subkind), ("midjourney", "Midjourney", "generator", "generated"))
        self.assertEqual((a.src.job, a.src.group_kind, a.src.group_key, a.src.user, a.src.model), (JOB, "job", "mj/" + JOB, "davidhjlindberg", "v8.1"))
        self.assertEqual((a.prompt, a.ai_marker), ("Harbor at dawn, fishing boats in fog, 35mm film still", True))
        named = self.look(self.drop("davidhjlindberg_Harbor_at_dawn_fishing_boats_in_fog_%s_2.png" % JOB, texts=[("Description", MJ_TEXT)]))
        self.assertEqual((named.src.id, named.src.group_key, named.src.index), ("midjourney", a.src.group_key, 2))      # the same job as the one that kept its name
        self.assertEqual(named.prompt, a.prompt)                                           # and the whole prompt, not the name's cut-off one

    def test_only_the_prompts_own_words_count_as_evidence(self):
        from reda.mind import features
        a = self.look(self.drop("download.png", texts=[("Description", MJ_TEXT)]))
        words = {t[2:] for t in features(a) if t.startswith("w:")}
        self.assertTrue({"harbor", "fishing", "boats"} <= words, words)
        self.assertFalse(words & {"https", "run", "profile", "7wh246l", "job", "1ef95a0b", "xl4w", "7v2x"}, words)

    def test_it_is_filed_named_and_grouped_like_one_that_kept_its_name(self):
        hf = self.reda.create_project("Harbor Film", template="film", code="HF")
        self.come(self.drop("untitled.png", texts=[("Description", "https://s.mj.run/y a red bicycle against a white wall --v 8.1 Job ID: " + JOB)]))
        self.reda.assign_loose(hf["id"], ids=[self.waiting()[0]["id"]])
        row = self.reda.db.one("SELECT * FROM files WHERE status='filed'")
        self.assertEqual((row["source"], row["model"], row["prompt"]), ("midjourney", "v8.1", "a red bicycle against a white wall"))
        self.assertIn("a-red-bicycle-against-a-white-wall", row["name"])                  # in the library it gets a name that says what it is
        group = self.reda.db.one("SELECT kind, key, label FROM groups WHERE id=?", (row["group_id"],))
        self.assertEqual((group["kind"], group["key"], group["label"]), ("job", "mj/" + JOB, "a-red-bicycle-against-a-white-wall"))
        read = dict(self.reda.explain(file_id=row["id"])["read"])
        self.assertEqual(read["The file itself says"], "Made with Midjourney (v8.1), by the text kept inside it.")
        self.assertEqual(read["Made from the prompt"], "a red bicycle against a white wall")

    def test_a_picture_with_no_name_to_go_by_is_known_by_its_content_credentials(self):
        gpt = manifest(info=[("OpenAI Media Service API", "")], agent=("gpt-image", "2.0"), source=GENERATED, thumbnail=40000)
        a = self.look(self.drop("image (3).png", c2pa=gpt))
        self.assertEqual((a.src.id, a.src.category, a.src.model, a.subkind, a.ai_marker), ("chatgpt", "generator", "gpt-image-2.0", "generated", True))
        self.come("image (3).png")
        read = dict(self.reda.explain(loose_id=self.waiting()[0]["id"])["read"])
        self.assertEqual((read["From"], read["The file itself says"]), ("ChatGPT", "Made with ChatGPT (gpt-image-2.0), by its Content Credentials."))

    def test_the_name_is_believed_about_the_tool_and_the_file_fills_in_the_model(self):
        gpt = manifest(info=[("OpenAI Media Service API", "")], agent=("gpt-image", "2.0"), source=GENERATED)
        a = self.look(self.drop("hf_20261031_145629_248a989e-0569-42d9-b301-d00702b5d7bb.png", c2pa=gpt, texts=[("hf-job-id", "248a989e-0569-42d9-b301-d00702b5d7bb")]))
        self.assertEqual((a.src.id, a.src.model, a.src.job), ("higgsfield", "gpt-image-2.0", "248a989e-0569-42d9-b301-d00702b5d7bb"))

    def test_an_edited_screenshot_stays_a_screenshot(self):
        edit = manifest(info=[("Adobe Photoshop", "25.0.0")], agent="Adobe Firefly", source=COMPOSITE)
        a = self.look(self.drop("Screenshot 2026-11-02 at 09.14.03.png", c2pa=edit))
        self.assertEqual((a.src.category == "generator", a.subkind, a.ai_marker), (False, "screenshot", True))

    def test_an_analysis_from_an_older_ordna_is_topped_up_not_redone(self):
        from reda.analyze import Asset, refresh
        a = self.look(self.drop("download.png", texts=[("Description", MJ_TEXT)]))
        old = a.to_cache()
        old["probe"] = {"width": 8, "height": 8, "prompt": MJ_TEXT}                        # what 0.12 kept: the raw line, and no word of who made it
        old["src"] = dict(old["src"], id="", label="", category="local", job="", group_kind="", group_key="", prompt="", model="", user="")
        old["subkind"], old["v"] = "graphic", 4
        again = refresh(Asset.from_cache(old))
        self.assertEqual((again.src.id, again.subkind, again.src.group_key, again.prompt), ("midjourney", "generated", "mj/" + JOB, "Harbor at dawn, fishing boats in fog, 35mm film still"))
        plain = self.look(self.drop("plain.png"))
        topped = refresh(Asset.from_cache(dict(plain.to_cache(), v=4)))
        self.assertEqual(topped.probe.get("made"), {})                                     # looked at once; not again on every start
