"""Build Ordna for Windows from a new engine and the Python of an earlier, tested Windows build.

    python3 build_win.py --engine SRC --previous DIR --out DIR

SRC       the folder that holds reda/ (and bridges/, if it has them) of the version to build
--previous the unpacked earlier installer (7z x Ordna-X-windows-setup.exe): its python/ (trimmed Python 3.12 with
           Pillow and the ._pth that puts ..\\engine on the path) is reused as it is, and its engine/bridges when SRC
           has none
--out      a new folder

The same steps as windows/build.py in Ordna's source (the launcher, its version resource, the installer, the licence
page), recovered from the build of 0.12.0: the launcher compiled here is byte for byte the shipped 0.12.0 one apart from
the time stamp and checksum. Needs mingw-w64 (x86_64-w64-mingw32-gcc, windres) and NSIS (makensis).
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ORG = "ced769d5-999d-46c5-b344-5de0f27dbbc3"
BENEFITS = {"subscription": "abd83c0d-1848-4c0e-9a42-f7b7c9d1ec13", "once": "ad978632-6739-477c-812a-f2a1e4c96a9d"}

README = """Ordna {v} for Windows

Ordna files what lands in your Downloads and on your Desktop where it belongs: into your projects, or into a
library it keeps in order. It asks when it is unsure, and every move can be put back.

Start Ordna from the Start menu. The octopus in the notification area of the taskbar (by the clock; under the
little arrow if it is hidden) opens Ordna, pauses it and quits it. Closing Ordna's window keeps it filing.

This copy is not yet signed with a Windows certificate, so Windows may say that it protected your PC the first time.
Choose More info, then Run anyway. That is asked once.

Ordna works in full for {trial} days. Then add a licence key in Settings, Licence:
https://davidhjalmarlindberg.com/ordna/

To remove Ordna: Settings, Apps, Installed apps, Ordna, Uninstall. Your files, your library and Ordna's notes
(in AppData\\Local\\Ordna) stay where they are.

Ordna needs Windows 10 or 11 (64-bit) and Microsoft Edge, which comes with Windows.
"""


def run(*cmd: str, cwd: str = "") -> None:
    subprocess.run(cmd, check=True, cwd=cwd or None)


def engine_version(src: str) -> str:
    m = re.search(r'^__version__\s*=\s*["\']([0-9.]+)["\']', open(os.path.join(src, "reda", "__init__.py")).read(), re.M)
    if not m:
        raise SystemExit("no __version__ in reda/__init__.py")
    return m.group(1)


def trial_days(src: str) -> int:
    s = open(os.path.join(src, "reda", "licence.py")).read()
    m = re.search(r'^TRIAL_DAYS\s*(?:,\s*\w+\s*)*=\s*(\d+)', s, re.M)
    if not m:
        raise SystemExit("no TRIAL_DAYS in reda/licence.py: say how long the trial is before building")
    return int(m.group(1))


def copy_engine(src: str, previous: str, dst: str) -> None:
    shutil.copytree(os.path.join(src, "reda"), os.path.join(dst, "reda"),
                    ignore=shutil.ignore_patterns("__pycache__", "*.pyc", "store.json", ".DS_Store", "._*"))
    with open(os.path.join(dst, "reda", "store.json"), "w") as fh:
        json.dump({"organization_id": ORG, "benefits": BENEFITS}, fh)
    bridges = os.path.join(src, "bridges")
    if not os.path.isdir(bridges):
        bridges = os.path.join(previous, "engine", "bridges")
    shutil.copytree(bridges, os.path.join(dst, "bridges"), ignore=shutil.ignore_patterns(".DS_Store", "._*"))


def launcher(version: str, out: str) -> None:
    a, b, c = (version.split(".") + ["0", "0"])[:3]
    with tempfile.TemporaryDirectory() as tmp:
        rc = open(os.path.join(HERE, "ordna.rc")).read()
        rc = rc.replace("VER_A,VER_B,VER_C", "%s,%s,%s" % (a, b, c)).replace("VER_TEXT", '"%s"' % version)
        with open(os.path.join(tmp, "ordna.rc"), "w") as fh:
            fh.write(rc)
        for f in ("Ordna.ico", "ordna.manifest"):
            shutil.copy(os.path.join(HERE, f), tmp)
        run("x86_64-w64-mingw32-windres", "ordna.rc", "-O", "coff", "-o", "res.o", cwd=tmp)
        run("x86_64-w64-mingw32-gcc", "-O2", "-s", "-Wall", "-municode", "-mwindows", "-o", out,
            os.path.join(HERE, "launcher.c"), os.path.join(tmp, "res.o"), "-lshell32")


def installer(version: str, trial: int, app: str, out_dir: str) -> str:
    name = "Ordna-%s-windows-setup.exe" % version
    nsi = open(os.path.join(HERE, "installer.nsi")).read()
    old = "It works in full for 7 days;"
    if old not in nsi:
        raise SystemExit("installer.nsi: the trial sentence is not where it was")
    nsi = nsi.replace(old, "It works in full for %d days;" % trial)
    with tempfile.TemporaryDirectory() as tmp:
        script = os.path.join(tmp, "installer.nsi")
        with open(script, "w", encoding="utf-8-sig") as fh:
            fh.write(nsi)
        for f in ("Ordna.ico", "licence.txt"):
            shutil.copy(os.path.join(HERE, f), tmp)
        size_kb = sum(os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(app) for f in fs) // 1024
        a, b, c = (version.split(".") + ["0", "0"])[:3]
        run("makensis", "-V2", "-DVERSION=%s" % version, "-DVERSION4=%s.%s.%s.0" % (a, b, c),
            "-DAPP=%s" % app, "-DOUT=%s" % os.path.join(out_dir, name), "-DSIZE_KB=%d" % size_kb, script)
    return os.path.join(out_dir, name)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--engine", required=True)
    ap.add_argument("--previous", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    src, prev, out = (os.path.abspath(p) for p in (args.engine, args.previous, args.out))
    if os.path.exists(out):
        raise SystemExit("%s exists: build into a new folder" % out)
    version, trial = engine_version(src), trial_days(src)
    app = os.path.join(out, "Ordna")
    os.makedirs(app)
    shutil.copytree(os.path.join(prev, "python"), os.path.join(app, "python"),
                    ignore=shutil.ignore_patterns("__pycache__"))
    if not os.path.isdir(os.path.join(app, "python", "Lib", "site-packages", "PIL")):
        raise SystemExit("the earlier build's Python has no Pillow")
    copy_engine(src, prev, os.path.join(app, "engine"))
    launcher(version, os.path.join(app, "Ordna.exe"))
    for f in ("Ordna.ico", "tray.ico"):
        shutil.copy(os.path.join(HERE, f), app)
    with open(os.path.join(app, "Read me.txt"), "w", newline="\r\n", encoding="utf-8") as fh:
        fh.write(README.format(v=version, trial=trial))
    setup = installer(version, trial, app, out)
    zpath = os.path.join(out, "Ordna-%s-windows-x64.zip" % version)
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for d, _, fs in os.walk(app):
            for f in sorted(fs):
                full = os.path.join(d, f)
                z.write(full, os.path.relpath(full, out))
    print(setup)
    print(zpath)
    return 0


if __name__ == "__main__":
    sys.exit(main())
