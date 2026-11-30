"""The editor scripts, run against stand-ins for Resolve's and Premiere's APIs.

These prove the scripts' own logic: which project they pick, which bins they
make, what they import and relink, and that a second run changes nothing. They
cannot prove the real applications behave like the stand-ins.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_reda as base  # noqa: E402

setUpModule = base.setUpModule

try:
    import lupa
    try:
        from lupa.luajit21 import LuaRuntime      # what Resolve runs
    except ImportError:
        try:
            from lupa.lua51 import LuaRuntime
        except ImportError:
            from lupa import LuaRuntime
except ImportError:
    lupa = None

MOCK_RESOLVE = r'''
local function Item(path)
  local i = { path = path, meta = {} }
  function i:GetClipProperty(k) if k == "File Path" then return self.path end return "" end
  function i:SetMetadata(k, v) self.meta[k] = v; return true end
  function i:ReplaceClip(p) self.path = p; return true end
  return i
end
local function Folder(name)
  local f = { name = name, subs = {}, clips = {} }
  function f:GetName() return self.name end
  function f:GetSubFolderList() return self.subs end
  function f:GetClipList() return self.clips end
  return f
end
pool = { root = Folder("Master"), imports = 0 }
function pool:GetRootFolder() return self.root end
function pool:GetCurrentFolder() return self.current or self.root end
function pool:SetCurrentFolder(f) self.current = f; return true end
function pool:AddSubFolder(parent, name) local f = Folder(name); table.insert(parent.subs, f); return f end
function pool:ImportMedia(paths)
  local out = {}
  for _, p in ipairs(paths) do
    local it = Item(p); table.insert(self.current.clips, it); table.insert(out, it); self.imports = self.imports + 1
  end
  return out
end
function add_existing(path) table.insert(pool.root.clips, Item(path)) end
local project = {}
function project:GetName() return PROJECT_NAME end
function project:GetMediaPool() return pool end
local manager = {}
function manager:GetCurrentProject() return project end
resolve = {}
function resolve:GetProjectManager() return manager end
function dump(folder, prefix, out)
  out = out or {}
  for _, c in ipairs(folder.clips) do
    out[#out + 1] = prefix .. "|" .. c.path .. "|" .. (c.meta.Shot or "") .. "|" .. (c.meta.Take or "")
  end
  for _, s in ipairs(folder.subs) do dump(s, prefix .. "/" .. s.name, out) end
  return table.concat(out, "\n")
end
'''


class Bridges(base.Case):
    def filed(self):
        from reda import bridge
        p = self.reda.create_project("Harbor Film", code="HARBOR")
        self.reda.set_active(p["id"])
        w = self.watcher()
        for c in base.MADE["clips"][:3]:
            self.arrive(os.path.basename(c))
        self.arrive(os.path.basename(base.MADE["voice"][0]))
        self.arrive(os.path.basename(base.MADE["stills"][0]))
        self.pump(w)
        return bridge.bridge_dir(self.reda.cfg), w

    def status(self, root, editor):
        with open(os.path.join(root, "status-%s.tsv" % editor)) as fh:
            return dict(line.rstrip("\n").split("\t", 1) for line in fh if "\t" in line)

    @unittest.skipUnless(lupa, "lupa is needed to run the Resolve script")
    def test_resolve_script_mirrors_bins_fills_shot_and_take_and_is_idempotent(self):
        from reda import bridge
        root, _ = self.filed()
        scripts = os.path.join(self.root, "resolve-scripts")
        bridge.RESOLVE_SCRIPTS, keep = scripts, bridge.RESOLVE_SCRIPTS
        try:
            bridge.install_resolve(self.reda.cfg)
        finally:
            bridge.RESOLVE_SCRIPTS = keep
        self.assertEqual(sorted(os.listdir(scripts)), ["Ordna Live Sync.lua", "Ordna Sync.lua"])
        with open(os.path.join(scripts, "Ordna Sync.lua")) as fh:
            script = fh.read()
        lua = LuaRuntime(unpack_returned_tuples=True)
        lua.execute(MOCK_RESOLVE)
        lua.globals().PROJECT_NAME = "harbor_film_edit_v3"
        lua.execute(script)
        tree = lua.eval('dump(pool.root, "")').split("\n")
        video = sorted(l for l in tree if l.startswith("/02_Video|"))
        self.assertEqual(len(video), 3)
        self.assertTrue(video[0].endswith("HARBOR_sh001_t01_higgsfield.mp4|sh001|1"))
        self.assertTrue(video[2].endswith("HARBOR_sh001_t03_higgsfield.mp4|sh001|3"))
        self.assertEqual(len([l for l in tree if l.startswith("/04_Audio/Voice/HARBOR - Keeper (Old)|")]), 1)
        self.assertEqual(len([l for l in tree if l.startswith("/01_Stills/Midjourney|")]), 1)
        st = self.status(root, "resolve")
        self.assertEqual((st["matched"], st["matched_by"], st["imported"], st["error"]),
                         ("Harbor Film", "name", "5", ""))
        lua.execute(script)                                    # again: nothing new
        self.assertEqual(lua.eval("pool.imports"), 5)
        self.assertEqual(self.status(root, "resolve")["imported"], "0")
        with open(os.path.join(root, "linked-resolve.tsv")) as fh:
            self.assertEqual(len(fh.read().splitlines()), 5)
        # the dashboard now sees the script as alive, and Ordna follows the editor
        self.assertEqual(bridge.read_status(self.reda.cfg)["resolve"]["state"], "live")

    @unittest.skipUnless(lupa, "lupa is needed to run the Resolve script")
    def test_resolve_script_relinks_clips_reda_moved_and_reports_its_own_failures(self):
        from reda import bridge
        root, _ = self.filed()
        with open(os.path.join(os.path.dirname(base.__file__), "..", "bridges", "resolve", "Ordna Sync.lua")) as fh:
            script = fh.read().replace("local REDA_BRIDGE = nil", 'local REDA_BRIDGE = "%s"' % root)
        row = self.files(kind="video")[0]
        lua = LuaRuntime(unpack_returned_tuples=True)
        lua.execute(MOCK_RESOLVE)
        lua.globals().PROJECT_NAME = "Untitled Project"       # no name match: falls back to the active one
        lua.globals().add_existing(row["original_path"])       # the edit imported it from Downloads
        lua.execute(script)
        st = self.status(root, "resolve")
        self.assertEqual((st["matched_by"], st["relinked"], st["imported"]), ("active", "1", "4"))
        self.assertIn("|" + row["path"] + "|", lua.eval('dump(pool.root, "")'))
        # live copy runs in rounds; a project that vanishes mid-run is reported, not hidden
        live = script.replace("local LIVE = false", "local LIVE = true")
        lua.globals().REDA_LIVE_ROUNDS = 1
        lua.execute("resolve.GetProjectManager = function() return { GetCurrentProject = function() return nil end } end")
        lua.execute(live)
        self.assertIn("No project is open", self.status(root, "resolve")["error"])

    @unittest.skipUnless(shutil.which("node"), "node is needed to run the Premiere panel logic")
    def test_premiere_panel_logic_imports_into_bins_relinks_and_is_idempotent(self):
        root, _ = self.filed()
        harness = os.path.join(os.path.dirname(os.path.abspath(__file__)), "premiere_harness.js")
        state = os.path.join(self.root, "premiere-state.json")
        row = self.files(kind="video")[0]
        with open(state, "w") as fh:                           # one clip was imported from Downloads earlier
            json.dump([{"clip": row["original_path"]}], fh)

        def run(name):
            out = subprocess.run(["node", harness, root, name, state], capture_output=True, text=True, timeout=60)
            self.assertEqual(out.returncode, 0, out.stderr)
            return json.loads(out.stdout)

        first = run("Harbor Film - Trailer")
        self.assertEqual((first["status"]["error"], first["status"]["matched_by"]), ("", "name"))
        self.assertEqual((first["status"]["relinked"], first["status"]["imported"]), (1, 4))
        bins = {b["bin"]: b for b in first["tree"] if "bin" in b}
        self.assertEqual(sorted(bins), ["01_Stills", "02_Video", "04_Audio"])
        self.assertEqual(len(bins["02_Video"]["items"]), 2)
        self.assertIn({"clip": row["path"]}, first["tree"])   # relinked in place, not duplicated
        voice = bins["04_Audio"]["items"][0]["items"][0]
        self.assertEqual(voice["bin"], "HARBOR - Keeper (Old)")
        second = run("Harbor Film - Trailer")
        self.assertEqual((second["status"]["imported"], second["status"]["relinked"]), (0, 0))
        self.assertEqual(second["tree"], first["tree"])
        self.assertEqual(self.status(root, "premiere")["matched"], "Harbor Film")
        missing = run("Some Other Edit")
        self.assertEqual(missing["status"]["matched_by"], "active")


if __name__ == "__main__":
    unittest.main(verbosity=2)
