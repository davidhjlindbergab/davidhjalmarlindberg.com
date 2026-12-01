"""Ordna's Windows pieces, one by one, on a real Windows. Run with the Python inside the installed Ordna:
    %LOCALAPPDATA%\\Programs\\Ordna\\python\\python.exe smoke.py OUTDIR
Prints one line per check and writes OUTDIR\\smoke.json. Exit code 1 if any check failed."""
import ctypes
import json
import os
import subprocess
import sys
import tempfile
import time
import traceback

OUT = sys.argv[1] if len(sys.argv) > 1 else "."
os.makedirs(OUT, exist_ok=True)
results = []


def check(name):
    def wrap(fn):
        t = time.time()
        try:
            detail = fn()
            results.append({"name": name, "ok": True, "detail": detail, "s": round(time.time() - t, 2)})
            print("OK   %s: %s" % (name, detail))
        except Exception as exc:
            results.append({"name": name, "ok": False, "detail": "%r\n%s" % (exc, traceback.format_exc()), "s": round(time.time() - t, 2)})
            print("FAIL %s: %r" % (name, exc))
            traceback.print_exc()
        return fn
    return wrap


from reda import winplat, places, mover, trash, keys, agent, desk, xattrs, fingerprint, config  # noqa: E402

WORK = tempfile.mkdtemp(prefix="ordna-smoke-", dir=os.path.expanduser("~"))


@check("python and sys.path")
def _():
    import sqlite3, ssl  # noqa: F401
    from PIL import Image  # noqa: F401
    return {"exe": sys.executable, "prefix": sys.prefix, "path": sys.path, "isolated": sys.flags.isolated,
            "sqlite": sqlite3.sqlite_version, "ssl": ssl.OPENSSL_VERSION}


@check("https to Polar (certificates from Windows)")
def _():
    import urllib.error
    import urllib.request
    try:                                         # any answer from the server means the secure connection worked
        with urllib.request.urlopen("https://api.polar.sh/v1/customer-portal/license-keys/validate", timeout=20) as r:
            return r.status
    except urllib.error.HTTPError as exc:
        return "TLS fine, the server answered %d" % exc.code


@check("known folders")
def _():
    out = {n: winplat.known_folder(n) for n in ("Downloads", "Desktop", "Documents", "Pictures", "LocalAppData", "Screenshots")}
    assert out["Downloads"] and os.path.isdir(out["Downloads"]), out
    assert out["Desktop"] and os.path.isdir(out["Desktop"]), out
    return out


@check("settings folder and watched folders")
def _():
    cfg = config.Config()
    assert cfg.home.lower().endswith(os.path.join("appdata", "local", "ordna")), cfg.home
    return {"home": cfg.home, "watch": cfg.watch_folders(), "library": cfg.library}


@check("drives")
def _():
    d = winplat.drives()
    assert any(x["root"].upper() == winplat.system_drive().upper() for x in d), d
    assert winplat.drive_kind(os.path.expanduser("~")) == "fixed"
    return d


@check("places: home, other drive, network path")
def _():
    home = places.where(os.path.join(os.path.expanduser("~"), "Documents"))
    assert home["kind"] in ("local", "cloud"), home
    unc = places.where(r"\\server\share\folder")
    other = [x for x in winplat.drives() if x["root"].upper() != winplat.system_drive().upper()]
    o = places.where(other[0]["root"]) if other else None
    return {"documents": home, "unc": unc, "other": o, "volumes": places.volumes(), "services": places.services(),
            "connected_unplugged": places.connected("Q:\\nothing\\here")}


@check("hidden files and shortcuts are left alone")
def _():
    from reda.watcher import ignorable, hidden
    p = os.path.join(WORK, "desktop.ini")
    open(p, "w").write("[.ShellClassInfo]\n")
    ctypes.windll.kernel32.SetFileAttributesW(p, 0x2 | 0x4)
    assert hidden(p) and ignorable("desktop.ini") and ignorable("Google Chrome.lnk") and ignorable("Site.url")
    assert not ignorable("report.pdf")
    q = os.path.join(WORK, "plain.txt")
    open(q, "w").write("x")
    assert not hidden(q) and not winplat.placeholder(q) and not places.cloud_only(q)
    return "ok"


@check("where a download came from (Zone.Identifier)")
def _():
    p = os.path.join(WORK, "brief.pdf")
    open(p, "wb").write(b"%PDF-1.4\n")
    with open(p + ":Zone.Identifier", "w") as fh:
        fh.write("[ZoneTransfer]\nZoneId=3\nReferrerUrl=https://www.example.com/page\nHostUrl=https://cdn.example.com/brief.pdf\n")
    got = xattrs.where_froms(p)
    assert got == ["https://cdn.example.com/brief.pdf", "https://www.example.com/page"], got
    return got


@check("moving: no overwrite, read-only file, other drive")
def _():
    a = os.path.join(WORK, "a.txt"); b = os.path.join(WORK, "sub", "b.txt")
    open(a, "w").write("a")
    mover.move(a, b)
    assert os.path.exists(b) and not os.path.exists(a)
    c = os.path.join(WORK, "c.txt"); open(c, "w").write("c")
    try:
        mover.move(c, b)
        raise AssertionError("overwrote")
    except FileExistsError:
        pass
    ro = os.path.join(WORK, "ro.txt"); open(ro, "w").write("r")
    os.chmod(ro, 0o444)
    mover.move(ro, os.path.join(WORK, "ro2.txt"))
    case = os.path.join(WORK, "Case.TXT"); open(case, "w").write("1")
    try:
        mover.move(c, os.path.join(WORK, "case.txt"))           # NTFS: the same name in other letters is the same file
        raise AssertionError("overwrote a file that differs only in case")
    except FileExistsError:
        pass
    return "ok"


@check("Recycle Bin: delete, find, put back")
def _():
    p = os.path.join(WORK, "to recycle %d.txt" % os.getpid())
    open(p, "w").write("recycle me")
    where = trash.to_trash(p)
    assert not os.path.exists(p), "still there"
    assert where and not where.startswith("recycle:"), where
    assert os.path.exists(where) and winplat.in_recycle_bin(where), where
    info = os.path.join(os.path.dirname(where), "$I" + os.path.basename(where)[2:])
    assert os.path.exists(info), info
    assert trash.locate("recycle:" + p) == where
    mover.move(where, p)
    trash.taken_back(where)
    assert os.path.exists(p) and not os.path.exists(info)
    return {"was": where, "sid": winplat.user_sid()}


@check("Recycle Bin: the engine's Delete and Undo")
def _():
    from reda.engine import Reda
    os.environ.pop("REDA_USER_HOME", None)
    home = tempfile.mkdtemp(prefix="ordna-engine-", dir=WORK)
    cfg = config.Config(os.path.join(home, "state"))
    cfg.set("library", os.path.join(home, "Library"))
    r = Reda(cfg)
    f = os.path.join(home, "Downloads", "old invoice.pdf")
    os.makedirs(os.path.dirname(f))
    open(f, "wb").write(b"%PDF-1.4 invoice")
    done = r.trash(paths=[f])
    assert done["moved"] == 1 and not os.path.exists(f), done
    back = r.undo_batch(done["batch"])
    assert back["restored"] == 1 and os.path.exists(f), back
    return {"trash": done, "undo": back}


@check("secrets (DPAPI)")
def _():
    sealed = winplat.protect(b"sk-test-123")
    assert sealed != b"sk-test-123" and winplat.unprotect(sealed) == b"sk-test-123"
    return len(sealed)


@check("start with Windows (Run key)")
def _():
    was = winplat.autostart()
    winplat.set_autostart('"C:\\Test\\Ordna.exe" --background')
    got = winplat.autostart()
    winplat.set_autostart(was)
    assert got == '"C:\\Test\\Ordna.exe" --background', got
    return {"before": was, "after": winplat.autostart()}


@check("programs: alive or not")
def _():
    assert winplat.process_alive(os.getpid())
    p = subprocess.Popen([sys.executable, "-c", "pass"])
    p.wait()
    time.sleep(0.5)
    assert not winplat.process_alive(p.pid)
    return "ok"


@check("thumbnails: Pillow and the Explorer thumbnail service")
def _():
    from PIL import Image
    img = os.path.join(WORK, "picture.png")
    Image.new("RGB", (800, 500), (120, 80, 220)).save(img)
    out1 = os.path.join(WORK, "t1.jpg")
    assert fingerprint.thumbnail(img, "image", out1, 360) and os.path.getsize(out1) > 0
    out2 = os.path.join(WORK, "t2.jpg")
    shell = subprocess.run([winplat.pythonw(), "-I", "-c", winplat._THUMB, img, out2, "256"], capture_output=True, timeout=60)
    ok = shell.returncode == 0 and os.path.exists(out2)
    return {"pillow": os.path.getsize(out1), "shell": ok, "code": shell.returncode, "err": shell.stderr.decode(errors="replace")[-400:]}


@check("folder chooser opens (and is cancelled)")
def _():
    title = "Ordna test chooser %d" % os.getpid()
    proc = subprocess.Popen([winplat.pythonw(), "-I", "-c", winplat._PICKER, title, ""], stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    found = 0
    user32 = ctypes.windll.user32
    user32.FindWindowW.restype = ctypes.c_void_p
    for _ in range(60):
        time.sleep(0.25)
        found = user32.FindWindowW(None, title)
        if found:
            break
    shot = ""
    if found:
        try:
            from PIL import ImageGrab
            shot = os.path.join(OUT, "folder-chooser.png")
            ImageGrab.grab().save(shot)
        except Exception as exc:
            shot = repr(exc)
        user32.PostMessageW(ctypes.c_void_p(found), 0x0010, 0, 0)        # WM_CLOSE
    try:
        code = proc.wait(20)
    except subprocess.TimeoutExpired:
        proc.kill()
        code = "hung"
    err = proc.stderr.read().decode(errors="replace")[-400:]
    assert found, "no chooser window appeared (exit %s, %s)" % (code, err)
    return {"window": bool(found), "exit": code, "shot": shot}


@check("keys file for smart mode")
def _():
    os.environ.pop("REDA_HOME", None)
    cfg = config.Config(os.path.join(WORK, "keys-state"))
    keys.put(cfg, "sk-ant-test-key")
    assert keys.get(cfg) == "sk-ant-test-key"
    raw = open(keys._file(cfg) + ".dpapi", "rb").read()
    assert b"sk-ant-test-key" not in raw
    keys.forget(cfg)
    assert keys.get(cfg) == ""
    return "ok"



@check("1.0: the version and the store")
def _():
    import reda
    from reda import licence
    assert reda.__version__ == "1.1.0", reda.__version__
    from reda import side
    assert side.path() == "", "the Mac helper is not for Windows"          # no card at the edge here yet: notifications say it
    assert licence.TRIAL_DAYS == 14 and len(licence.STORE["benefits"]) == 2 and licence.STORE["organization_id"], licence.STORE
    return {"version": reda.__version__, "trial": licence.TRIAL_DAYS, "benefits": sorted(licence.STORE["benefits"])}


@check("1.0: where Ordna online is (online.json over https, Windows certificates)")
def _():
    import urllib.error
    from reda import online
    try:
        got = online._fetch(online.WHERE)
    except urllib.error.HTTPError as exc:        # the site answered over TLS; the file is not on it yet (before the site's 1.0 goes live)
        got = "the site answered %d: online.json is not live yet" % exc.code
    w = online.where(config.Config())
    assert w["url"].startswith("https://") and online._ok(w["url"]), w
    return {"site": got, "where": w}


@check("1.0: the store's deactivate reached over https")
def _():
    from reda import licence
    try:
        licence._post("deactivate", {"key": "ORDNA-TEST-NOT-A-KEY", "organization_id": licence.STORE["organization_id"],
                                     "activation_id": "00000000-0000-0000-0000-000000000000"}, timeout=20)
        return "answered"
    except ValueError as exc:                    # the store said no to a made-up key: the secure connection worked
        return "the store refused a made-up key, as it should: %s" % exc


@check("1.0: a generated picture says how it was made")
def _():
    import io
    from PIL import Image, PngImagePlugin
    from reda import made
    info = PngImagePlugin.PngInfo()
    info.add_text("Description", "a purple octopus filing papers --v 7 Job ID: 0f6c1a2b-3c4d-4e5f-8a9b-0c1d2e3f4a5b")
    p = os.path.join(WORK, "octo.png")
    Image.new("RGB", (64, 64), (90, 70, 160)).save(p, pnginfo=info)
    got = made.read(p, "png") or made.read(p, ".png")
    assert "0f6c1a2b-3c4d-4e5f-8a9b-0c1d2e3f4a5b" in json.dumps(got), got
    return got

with open(os.path.join(OUT, "smoke.json"), "w") as fh:
    json.dump(results, fh, indent=1, default=str)
bad = [r["name"] for r in results if not r["ok"]]
print("\n%d checks, %d failed%s" % (len(results), len(bad), (": " + ", ".join(bad)) if bad else ""))
sys.exit(1 if bad else 0)
