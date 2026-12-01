# Building Ordna for Windows without Ordna's full source tree

Recovered on 1 Dec 2026 from the session that first built Ordna for Windows (windows/ in its source tree):
`launcher.c`, `ordna.rc`, `ordna.manifest`, `installer.nsi`, the two icons. Rebuilt with the 0.12.0 version, the
launcher is byte for byte the shipped 0.12.0 `Ordna.exe` apart from the time stamp and checksum, and the installer
holds the same 746 files.

`build_win.py` reuses the Python of an earlier tested installer (trimmed Python 3.12 with Pillow) and puts in a new
engine:

    7z x -oPREV Ordna-0.12.0-windows-setup.exe
    python3 build_win.py --engine SRC --previous PREV --out OUT     # SRC holds reda/ (and bridges/)

It writes Ordna's store ids (organisation and the two licence benefits) into `reda/store.json`, takes the trial
length from `reda/licence.py` for the installer and the read-me, and needs mingw-w64 and NSIS (makensis).
`licence.txt` is the text of /ordna/terms/ (the installer's licence page): make it again when the terms change.
