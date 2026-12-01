"""The installed Ordna for Windows, as someone would use it: start it, go through the setup, let a file land in
Downloads, open the window, drop a file on the icon, quit. Screenshots and logs go to OUTDIR.
    %LOCALAPPDATA%\\Programs\\Ordna\\python\\python.exe apptest.py OUTDIR"""
import ctypes
import http.client
import json
import os
import shutil
import subprocess
import sys
import time
import traceback

OUT = sys.argv[1] if len(sys.argv) > 1 else "."
os.makedirs(OUT, exist_ok=True)
APP = os.path.join(os.environ["LOCALAPPDATA"], "Programs", "Ordna")
EXE = os.path.join(APP, "Ordna.exe")
HOME = os.path.join(os.environ["LOCALAPPDATA"], "Ordna")
results = []
user32 = ctypes.windll.user32
user32.FindWindowW.restype = ctypes.c_void_p


def step(name, fn):
    t = time.time()
    try:
        detail = fn()
        results.append({"name": name, "ok": True, "detail": detail, "s": round(time.time() - t, 1)})
        print("OK   %s: %s" % (name, json.dumps(detail, default=str)[:600]))
        return detail
    except Exception as exc:
        results.append({"name": name, "ok": False, "detail": "%r\n%s" % (exc, traceback.format_exc()), "s": round(time.time() - t, 1)})
        print("FAIL %s: %r" % (name, exc))
        traceback.print_exc()
        return None


def shot(name):
    try:
        from PIL import ImageGrab
        ImageGrab.grab(all_screens=True).save(os.path.join(OUT, name))
        return name
    except Exception as exc:
        return repr(exc)


def conn():
    port = int(open(os.path.join(HOME, "port")).read().strip())
    token = open(os.path.join(HOME, "token")).read().strip()
    return port, token


def call(method, path, body=None, timeout=20):
    port, token = conn()
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=timeout)
    headers = {"Cookie": "reda_session=" + token, "Host": "127.0.0.1:%d" % port}
    data = None
    if body is not None:
        data = json.dumps(body).encode()
        headers.update({"Content-Type": "application/json", "X-Ordna": "1"})
    c.request(method, path, body=data, headers=headers)
    r = c.getresponse()
    raw = r.read()
    if r.status != 200:
        raise RuntimeError("%s %s -> %d %s" % (method, path, r.status, raw[:300]))
    return json.loads(raw) if raw else None


def processes():
    out = subprocess.run(["tasklist", "/FI", "IMAGENAME eq Ordna.exe", "/FO", "CSV", "/NH"], capture_output=True, text=True).stdout
    return [l for l in out.splitlines() if l.startswith('"Ordna.exe"')]


def wait_for(fn, seconds, what):
    end = time.time() + seconds
    last = None
    while time.time() < end:
        try:
            last = fn()
            if last:
                return last
        except Exception as exc:
            last = exc
        time.sleep(0.5)
    raise TimeoutError("%s (last: %r)" % (what, last))


def start():
    subprocess.Popen([EXE, "--background"], close_fds=True)
    wait_for(lambda: os.path.exists(os.path.join(HOME, "port")) and call("GET", "/api/state?since=-1"), 120, "the engine to answer")
    tray = wait_for(lambda: user32.FindWindowW("OrdnaTray", None), 30, "the tray window")
    return {"processes": processes(), "tray": bool(tray), "state_version": call("GET", "/api/state?since=-1")["version"]}


def survey():
    s = call("GET", "/api/survey")
    assert s.get("windows") is True, s
    return {k: s.get(k) for k in ("home", "folders", "cloud", "drives", "library")}


def setup():
    from reda import winplat
    downloads = winplat.known_folder("Downloads")
    body = {"library": os.path.join(os.path.expanduser("~"), "Ordna Library"),
            "watch": [{"path": downloads, "delay_minutes": 0}], "notifications": True, "look": False,
            "login": True}
    done = call("POST", "/api/setup", body)
    st = call("GET", "/api/state?since=-1")
    assert st["onboarded"], st
    return {"setup": done, "autostart": winplat.autostart()}


def arrive():
    from reda import winplat
    downloads = winplat.known_folder("Downloads")
    from PIL import Image
    p = os.path.join(downloads, "Tuvstar poster v2.png")
    Image.new("RGB", (1200, 800), (40, 30, 120)).save(p)
    with open(p + ":Zone.Identifier", "w") as fh:
        fh.write("[ZoneTransfer]\nZoneId=3\nHostUrl=https://images.example.com/tuvstar.png\n")
    open(os.path.join(downloads, "notes from the meeting.txt"), "w").write("Tuvstar: next steps, budget, dates.")
    open(os.path.join(downloads, "Shortcut to something.lnk"), "wb").write(b"L\0\0\0")     # must be left alone

    def seen():
        st = call("GET", "/api/state?since=-1")
        names = [n for g in st.get("waiting") or [] for n in g.get("names") or []]
        filed = [e["message"] for e in st.get("events") or [] if e.get("type") == "file"]
        return (names or filed) and {"waiting": names, "filed": filed, "counts": st.get("counts")}
    got = wait_for(seen, 90, "the new files to be noticed")
    time.sleep(8)
    st = call("GET", "/api/state?since=-1")
    got["events"] = [(e.get("type"), e.get("message")) for e in st.get("events") or []][:12]
    got["downloads_now"] = sorted(os.listdir(downloads))
    assert os.path.exists(os.path.join(downloads, "Shortcut to something.lnk")), "the shortcut was moved"
    assert not any("Shortcut to something" in n for n in got["waiting"]), got
    return got


def window():
    subprocess.Popen([EXE], close_fds=True)                 # a second start opens the first one's window
    from reda import winapp
    hwnd = wait_for(lambda: winapp._find_window(), 60, "the dashboard window")
    time.sleep(6)
    user32.SetForegroundWindow(ctypes.c_void_p(hwnd))
    time.sleep(1)
    s1 = shot("dashboard.png")
    subprocess.Popen([EXE], close_fds=True)                 # and again: the same window, not a second one
    time.sleep(5)
    wins = []

    @ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)
    def each(h, _):
        t = ctypes.create_unicode_buffer(128)
        user32.GetWindowTextW(ctypes.c_void_p(h), t, 128)
        if t.value == "Ordna" and user32.IsWindowVisible(ctypes.c_void_p(h)):
            wins.append(h)
        return True
    user32.EnumWindows(each, 0)
    return {"hwnd": hwnd, "windows_titled_Ordna": len(wins), "shot": s1}


def menu():
    """The octopus's menu, as if clicked: pause, resume, start with Windows."""
    from reda import winapp, winplat
    tray = user32.FindWindowW("OrdnaTray", None)
    assert tray
    before = winplat.autostart()
    user32.PostMessageW(ctypes.c_void_p(tray), 0x0111, winapp.MENU["pause"], 0)
    wait_for(lambda: call("GET", "/api/state?since=-1").get("paused"), 15, "pause")
    user32.PostMessageW(ctypes.c_void_p(tray), 0x0111, winapp.MENU["pause"], 0)
    wait_for(lambda: not call("GET", "/api/state?since=-1").get("paused"), 15, "resume")
    user32.PostMessageW(ctypes.c_void_p(tray), 0x0111, winapp.MENU["login"], 0)
    off = wait_for(lambda: winplat.autostart() != before and ("off" if not winplat.autostart() else "on"), 10, "login toggled")
    user32.PostMessageW(ctypes.c_void_p(tray), 0x0111, winapp.MENU["login"], 0)
    wait_for(lambda: winplat.autostart() == before, 10, "login back")
    return {"pause": "ok", "login": off, "autostart": winplat.autostart()}


def goto():
    call("POST", "/api/goto", {"tab": "settings"})
    time.sleep(4)
    return shot("dashboard-settings.png")


def drop():
    p = os.path.join(os.path.expanduser("~"), "Desktop", "Fladder invoice 2026.pdf")
    os.makedirs(os.path.dirname(p), exist_ok=True)
    open(p, "wb").write(b"%PDF-1.4\n% Fladder invoice\n")
    subprocess.Popen([EXE, p], close_fds=True)

    def done():
        st = call("GET", "/api/state?since=-1")
        msgs = [e["message"] for e in st.get("events") or []]
        names = [n for g in st.get("waiting") or [] for n in g.get("names") or []]
        return (any("Fladder invoice" in m for m in msgs) or any("Fladder invoice" in n for n in names)) and {"events": msgs[:8], "waiting": names}
    return wait_for(done, 60, "the dropped file to be read")


def trash_and_undo():
    st = call("GET", "/api/state?since=-1")
    ids = [i for g in st.get("waiting") or [] for i in g.get("ids") or []]
    assert ids, st.get("waiting")
    r = call("POST", "/api/trash", {"loose": ids[:1]})
    assert r["moved"] == 1, r
    back = call("POST", "/api/undo/last", {})
    return {"trash": r, "undo": back}


def summary():
    """1.0: what Ordna has done, and its picture saved to the Desktop (O_BINARY, O_EXCL) and shown in File Explorer."""
    import base64
    import io
    from PIL import Image, ImageDraw
    nums = call("POST", "/api/summary", {})
    assert isinstance(nums, dict) and "trial_days" in nums, nums
    img = Image.new("RGB", (640, 360), (18, 15, 32))
    d = ImageDraw.Draw(img)
    for i in range(0, 640, 7):
        d.line([(i, 0), (639 - i, 359)], fill=(168, 146, 255 - (i % 120)))
    buf = io.BytesIO(); img.save(buf, "PNG"); raw = buf.getvalue()
    r = call("POST", "/api/summary/picture", {"png": "data:image/png;base64," + base64.b64encode(raw).decode()})
    from reda import winplat
    desk = winplat.known_folder("Desktop")
    saved = [f for f in os.listdir(desk) if f.startswith("My files, filed by Ordna")]
    assert saved, os.listdir(desk)
    got = open(os.path.join(desk, saved[0]), "rb").read()
    assert got == raw, (len(got), len(raw))
    time.sleep(3)
    shot("summary-saved.png")
    still = os.path.exists(os.path.join(desk, saved[0]))     # Ordna must not file its own picture away
    os.remove(os.path.join(desk, saved[0]))
    return {"numbers": nums, "saved": r, "bytes": len(got), "left_on_desktop": still}


def quit_():
    subprocess.run([EXE, "--quit"], timeout=60)
    wait_for(lambda: not processes(), 30, "Ordna to stop")
    try:
        call("GET", "/api/state?since=-1", timeout=3)
        raise AssertionError("still answering")
    except (OSError, RuntimeError):
        pass
    return {"processes": processes(), "tray": bool(user32.FindWindowW("OrdnaTray", None))}


def logs():
    for name in ("engine.log", "settings.json"):
        p = os.path.join(HOME, name)
        if os.path.exists(p):
            shutil.copy(p, os.path.join(OUT, name))
    return os.listdir(HOME)


step("start in the background", start)
step("setup survey", survey)
step("setup", setup)
step("files land in Downloads", arrive)
step("the window", window)
step("the octopus's menu", menu)
step("the menu asks the window for a page", goto)
step("a file dropped on the icon", drop)
step("delete and undo", trash_and_undo)
step("1.0: what Ordna did, and its picture", summary)
step("quit", quit_)
step("start again after quitting", start)
step("quit again", quit_)
step("logs", logs)
with open(os.path.join(OUT, "apptest.json"), "w") as fh:
    json.dump(results, fh, indent=1, default=str)
bad = [r["name"] for r in results if not r["ok"]]
print("\n%d steps, %d failed%s" % (len(results), len(bad), (": " + ", ".join(bad)) if bad else ""))
sys.exit(1 if bad else 0)
