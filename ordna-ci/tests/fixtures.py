"""Builds a small, realistic mess to test against.

Everything is synthetic: test-pattern video, sine-wave audio, invented names
that follow the naming shapes real tools use. Nothing here is real footage.
"""
from __future__ import annotations

import gzip
import os
import plistlib
import shutil
import subprocess
import sys
import zipfile

FFMPEG = shutil.which("ffmpeg")
WHERE = "com.apple.metadata:kMDItemWhereFroms"
QUAR = "com.apple.quarantine"
CAPTURE = "com.apple.metadata:kMDItemIsScreenCapture"

SHOTS = [  # (pattern, prompt, job uuid, clip uuids)
    ("testsrc2=s=640x360", "Wide_shot_of_a_harbor_at_dawn_with_fog_rolling_in",
     "11111111-aaaa-4bbb-8ccc-000000000001",
     ["a0000001-0000-4000-8000-000000000001", "a0000001-0000-4000-8000-000000000002",
      "a0000001-0000-4000-8000-000000000003"]),
    ("mandelbrot=s=640x360:rate=12", "Close_up_of_an_old_lighthouse_keeper_looking_out_to_sea",
     "11111111-aaaa-4bbb-8ccc-000000000002",
     ["a0000002-0000-4000-8000-000000000001", "a0000002-0000-4000-8000-000000000002"]),
    ("smptehdbars=s=640x360", "A_small_fishing_boat_crossing_rough_water_at_dusk",
     "11111111-aaaa-4bbb-8ccc-000000000003",
     ["a0000003-0000-4000-8000-000000000001"]),
]


def setx(path, name, value):
    """Extended attributes carry the 'user.' prefix on Linux; Ordna reads both."""
    try:
        if sys.platform == "darwin":
            subprocess.run(["xattr", "-wx", name, value.hex(), path], check=True)
        else:
            os.setxattr(path, "user." + name, value)
    except Exception:
        pass


def origin(path, urls, agent="Chrome"):
    if os.name == "nt":                          # Windows: what every browser writes beside a download
        with open(path + ":Zone.Identifier", "w") as fh:
            fh.write("[ZoneTransfer]\nZoneId=3\n" + ("ReferrerUrl=%s\n" % urls[1] if len(urls) > 1 else "")
                     + "HostUrl=%s\n" % urls[0])
        return
    setx(path, WHERE, plistlib.dumps(urls, fmt=plistlib.FMT_BINARY))
    setx(path, QUAR, ("0083;65000000;%s;" % agent).encode())


if os.name == "nt":
    # Windows dates a file's arrival by when it was made (st_birthtime), which os.utime leaves alone. A test that
    # makes a file look old sets that date too, as an old download would have it.
    import ctypes
    from ctypes import wintypes
    _utime = os.utime
    _k32 = ctypes.WinDLL("kernel32", use_last_error=True)
    _k32.CreateFileW.restype = wintypes.HANDLE
    _k32.CreateFileW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, wintypes.LPVOID, wintypes.DWORD,
                                 wintypes.DWORD, wintypes.HANDLE]
    _k32.SetFileTime.argtypes = [wintypes.HANDLE, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p]
    _k32.CloseHandle.argtypes = [wintypes.HANDLE]

    def _utime_and_birth(path, times=None, *args, **kwargs):
        _utime(path, times, *args, **kwargs)
        when = (times[1] if times else None) if not kwargs.get("ns") else kwargs["ns"][1] / 1e9
        if when is None or not isinstance(path, (str, bytes, os.PathLike)):
            return
        h = _k32.CreateFileW(os.fsdecode(path), 0x100, 0x7, None, 3, 0x02000000, None)   # FILE_WRITE_ATTRIBUTES
        if h in (None, wintypes.HANDLE(-1).value):
            return
        ft = ctypes.c_ulonglong(int((when + 11644473600) * 1e7))
        try:
            _k32.SetFileTime(h, ctypes.byref(ft), None, None)
        finally:
            _k32.CloseHandle(h)

    os.utime = _utime_and_birth


def ff(*args):
    subprocess.run([FFMPEG, "-v", "error", "-y", "-nostdin"] + list(args), check=True)


def still(out, pattern):
    ff("-f", "lavfi", "-i", pattern, "-frames:v", "1", out)


def clip(out, start_png, variant, seconds=1.0, size="640:360"):
    """A clip whose first frame is the still, then drifts differently per take."""
    drift = ["hue=h='t*%d'" % (40 + variant * 35),
             "zoompan=z='1+0.004*on*%d':d=1:s=640x360:fps=12" % (variant + 1)]
    ff("-loop", "1", "-t", str(seconds), "-i", start_png,
       "-vf", "%s,%s,scale=%s" % (drift[1], drift[0], size),
       "-r", "12", "-pix_fmt", "yuv420p", "-c:v", "libx264", "-preset", "ultrafast", out)


def docx(path, text):
    """A Word document with this text in it."""
    paras = "".join("<w:p><w:r><w:t>%s</w:t></w:r></w:p>" % (
        ln.replace("&", "&amp;").replace("<", "&lt;")) for ln in text.split("\n"))
    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr("[Content_Types].xml", "<Types/>")
        zf.writestr("word/document.xml", '<?xml version="1.0" encoding="UTF-8"?><w:document '
                    'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>%s'
                    "</w:body></w:document>" % paras)


def pdf(path, text):
    """A one-page PDF with this text in it, built by hand so the tests need no PDF library."""
    import zlib
    esc = lambda ln: ln.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    ops = "BT /F1 11 Tf 50 780 Td 14 TL\n" + "\n".join("(%s) Tj T*" % esc(ln) for ln in text.split("\n")) + "\nET"
    stream = zlib.compress(ops.encode("cp1252", "replace"))
    objs = [b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R "
            b"/Resources << /Font << /F1 5 0 R >> >> >>",
            b"<< /Length %d /Filter /FlateDecode >>\nstream\n" % len(stream) + stream + b"\nendstream",
            b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"]
    out, offsets = bytearray(b"%PDF-1.4\n"), []
    for i, body in enumerate(objs, 1):
        offsets.append(len(out))
        out += b"%d 0 obj\n" % i + body + b"\nendobj\n"
    xref = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1)
    out += b"".join(b"%010d 00000 n \n" % o for o in offsets)
    out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, xref)
    with open(path, "wb") as fh:
        fh.write(bytes(out))


def code_zip(path, top="Ordna"):
    """A zip of a small code project in one top folder, the way an app is shipped."""
    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr(top + "/README.md", "# %s\nKeeps Downloads and the Desktop clean.\n" % top)
        for name in ("engine.py", "server.py", "cli.py"):
            zf.writestr("%s/%s/%s" % (top, top.lower(), name), "print('hello')\n")


def with_exif(jpeg, camera=("Apple", "iPhone 15 Pro"), when="2026:11:20 10:11:12"):
    """Stamp a JPEG the way a camera does: who took it and when."""
    make, model = (camera[0] + "\0").encode(), (camera[1] + "\0").encode()
    stamp = (when + "\0").encode()
    entry = lambda tag, typ, cnt, val: tag.to_bytes(2, "little") + typ.to_bytes(2, "little") + \
        cnt.to_bytes(4, "little") + val.to_bytes(4, "little")
    at_make, at_model = 50, 50 + len(make)
    at_exif = at_model + len(model)
    tiff = b"II*\x00" + (8).to_bytes(4, "little") + (3).to_bytes(2, "little") + \
        entry(0x010F, 2, len(make), at_make) + entry(0x0110, 2, len(model), at_model) + \
        entry(0x8769, 4, 1, at_exif) + b"\0\0\0\0" + make + model + \
        (1).to_bytes(2, "little") + entry(0x9003, 2, len(stamp), at_exif + 18) + b"\0\0\0\0" + stamp
    payload = b"Exif\x00\x00" + tiff
    with open(jpeg, "rb") as fh:
        data = fh.read()
    with open(jpeg, "wb") as fh:
        fh.write(data[:2] + b"\xff\xe1" + (len(payload) + 2).to_bytes(2, "big") + payload + data[2:])


def continuation(out, earlier_clip, variant=3):
    """A clip that starts on the last frame of another, the way an extended generation does."""
    last = out + ".last.png"
    ff("-sseof", "-0.6", "-i", earlier_clip, "-update", "1", last)
    clip(out, last, variant)
    os.remove(last)


def tone(out, freq, seconds=1.0):
    ff("-f", "lavfi", "-i", "sine=frequency=%d:duration=%s" % (freq, seconds), out)


def build(downloads, desktop):
    """Fill two folders. Returns a dict of the notable paths."""
    os.makedirs(downloads, exist_ok=True)
    os.makedirs(desktop, exist_ok=True)
    made = {"stills": [], "clips": [], "upscales": []}
    D = lambda n: os.path.join(downloads, n)
    K = lambda n: os.path.join(desktop, n)
    day = 20
    for i, (pattern, prompt, job, clips) in enumerate(SHOTS):
        png = D("janedoe_%s_%s_%d.png" % (prompt[:44], job, i % 4))
        still(png, pattern)
        origin(png, ["https://www.midjourney.com/"])
        made["stills"].append(png)
        for t, cid in enumerate(clips):
            mp4 = D("hf_202611%02d_10%02d%02d_%s.mp4" % (day, i, t * 7, cid))
            clip(mp4, png, t)
            origin(mp4, ["https://higgsfield.ai/"])
            made["clips"].append(mp4)
    # an upscale of the first clip, named the way Topaz names them
    first = made["clips"][0]
    up = D(os.path.basename(first)[:-4] + "-precise-upscale-model-starlight-precise-2-6-sharpness-1-"
           "resolution-4k-frame-rate-24-fps-h-264.mp4")
    ff("-i", first, "-vf", "scale=1280:720", "-c:v", "libx264", "-preset", "ultrafast", up)
    origin(up, ["https://app.topazlabs.com/api/files/a0000001-0000-4000-8000-000000000001"])
    made["upscales"].append(up)
    # the same clip downloaded twice
    dup = D(os.path.basename(made["clips"][1])[:-4] + " (1).mp4")
    shutil.copy2(made["clips"][1], dup)
    origin(dup, ["https://higgsfield.ai/"])
    made["duplicate"] = dup
    # a platform that puts project and model in the name; two outputs of one generation
    for o in (1, 2):
        b = D("acme_harbor-film-project_camera-pushes-in-slowly_seedance-20-native_g7_out%d.mp4" % o)
        ff("-f", "lavfi", "-i", "rgbtestsrc=s=640x360:rate=12" if o == 1 else "pal75bars=s=640x360:rate=12",
           "-t", "1", "-pix_fmt", "yuv420p", "-c:v", "libx264", "-preset", "ultrafast", b)
        origin(b, ["https://app.blendalabs.com/"])
        made.setdefault("platform", []).append(b)
    # voice, music, sound effects
    for n, (voice, hhmm) in enumerate([("HARBOR - Keeper (Old)", "09_15_02"),
                                       ("HARBOR - Keeper (Old)", "09_18_40"), ("Narrator", "11_02_10")]):
        v = D("ElevenLabs_2026-11-20T%s_%s_ivc_sp100_s50_sb75_v3.mp3" % (hhmm, voice))
        tone(v, 220 + n * 40)
        origin(v, ["https://elevenlabs.io/"])
        made.setdefault("voice", []).append(v)
    m = D("ES_Low Tide - Mira Voss.mp3"); tone(m, 330, 2); origin(m, ["https://audiocdn.epidemicsound.com/a/b.mp3?token=secret"])
    s = D("ES_Waves, Ocean, Calm 02 - Epidemic Sound.wav"); tone(s, 110); origin(s, ["https://audiocdn.epidemicsound.com/a/c.wav?token=secret"])
    made["music"], made["sfx"] = m, s
    # a reference image saved from the web
    r = D("lighthouse-reference-04.jpg"); still(r, "gradients=s=640x360"); origin(r, ["https://images.example.org/x/04.jpg", "https://www.example.org/"])
    made["reference"] = r
    # stems delivered as a zip
    stems_dir = os.path.join(downloads, ".stems-tmp"); os.makedirs(stems_dir, exist_ok=True)
    z = D("Harbor Theme Stems.zip")
    with zipfile.ZipFile(z, "w") as zf:
        for part, f in (("Drums", 90), ("Bass", 60), ("Pads", 440)):
            w = os.path.join(stems_dir, "Harbor Theme (%s).wav" % part); tone(w, f, 0.5)
            zf.write(w, os.path.basename(w))
    shutil.rmtree(stems_dir)
    origin(z, ["https://suno-ai--studio-bounce-prod-web.modal.run/render/v1/x", "https://suno.com/"])
    made["stems_zip"] = z
    # things Ordna must leave alone
    for name, body in (("Invoice 20391.pdf", b"%PDF-1.4 test"), ("Some App Installer.dmg", b"x" * 2048),
                       ("website-build.zip", None), ("notes.txt", b"hello")):
        p = D(name)
        if body is None:
            with zipfile.ZipFile(p, "w") as zf:
                zf.writestr("index.html", "<html></html>"); zf.writestr("app.js", "1")
        else:
            with open(p, "wb") as fh:
                fh.write(body)
        made.setdefault("general", []).append(p)
    # ---- Desktop: screenshots, exports, a project file that links one export ----
    for n in range(3):
        sh = K("Screenshot 2026-11-2%d at 10.11.1%d.png" % (n, n)); still(sh, ["testsrc=s=320x200", "rgbtestsrc=s=320x200", "smptebars=s=320x200"][n])
        setx(sh, CAPTURE, b"bplist00\x09")
        made.setdefault("screenshots", []).append(sh)
    e1 = K("harbor_trailer_v03.mp4"); e2 = K("Sequence 01_3.mp4")
    for e, pat in ((e1, "yuvtestsrc=s=640x360:rate=12"), (e2, "testsrc=s=640x360:rate=12")):
        ff("-f", "lavfi", "-i", pat, "-t", "1", "-pix_fmt", "yuv420p", "-c:v", "libx264", "-preset", "ultrafast", e)
    made["exports"] = [e1, e2]
    lut = K("Harbor Dusk Look.cube")
    with open(lut, "w") as fh:
        fh.write("LUT_3D_SIZE 2\n" + "0 0 0\n" * 8)
    made["lut"] = lut
    xml = ("<?xml version='1.0'?><PremiereData><Media><ActualMediaFilePath>%s</ActualMediaFilePath>"
           "</Media></PremiereData>" % e2)
    pr = K("Harbor Edit.prproj")
    with open(pr, "wb") as fh:
        fh.write(gzip.compress(xml.encode()))
    made["prproj"], made["linked"] = pr, e2
    return made


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "/tmp/reda-mess"
    print(build(os.path.join(out, "Downloads"), os.path.join(out, "Desktop")))
