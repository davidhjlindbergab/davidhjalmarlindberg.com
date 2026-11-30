/* Runs the Premiere panel's logic against a stand-in for Premiere's API.
   Usage: node premiere_harness.js <bridge dir> <premiere project name> [state.json] */
"use strict";
const fs = require("fs");
const path = require("path");
const { syncOnce } = require(path.join(__dirname, "..", "bridges", "premiere", "reda-core.js"));
const [bridge, projectName, stateFile] = process.argv.slice(2);

class Item { constructor(name) { this.name = name; } }
class Clip extends Item {
  constructor(file) { super(path.basename(file)); this.file = file; }
  async getMediaFilePath() { return this.file; }
  async isOffline() { return !fs.existsSync(this.file); }
  async changeMediaFilePath(p) { this.file = p; this.name = path.basename(p); return true; }
}
class Bin extends Item {
  constructor(name) { super(name); this.items = []; }
  async getItems() { return this.items.slice(); }
  createBinAction(name) { return { run: () => this.items.push(new Bin(name)) }; }
}
const root = new Bin("root");
if (stateFile && fs.existsSync(stateFile)) {      // clips already in the project from an earlier run
  const load = (bin, data) => { for (const d of data) { if (d.bin) { const b = new Bin(d.bin); bin.items.push(b); load(b, d.items); } else bin.items.push(new Clip(d.clip)); } };
  load(root, JSON.parse(fs.readFileSync(stateFile, "utf8")));
}
const project = {
  name: projectName,
  async getRootItem() { return root; },
  lockedAccess(fn) { fn(); },
  executeTransaction(fn) { const actions = []; fn({ addAction: (a) => { actions.push(a); return true; } }); actions.forEach((a) => a.run()); return true; },
  async importFiles(paths, quiet, bin) { for (const p of paths) bin.items.push(new Clip(p)); return true; },
};
const ppro = {
  Project: { async getActiveProject() { return project; } },
  FolderItem: { cast: (i) => (i instanceof Bin ? i : null) },
  ClipProjectItem: { cast: (i) => (i instanceof Clip ? i : null) },
};
const io = {
  async read(p) { try { return fs.readFileSync(p, "utf8"); } catch (e) { return null; } },
  async write(p, text) { fs.writeFileSync(p, text); },
  async exists(p) { return fs.existsSync(p); },
};
const dump = (bin) => bin.items.map((i) => (i instanceof Bin ? { bin: i.name, items: dump(i) } : { clip: i.file }));
syncOnce({ ppro, io, bridge }).then((status) => {
  if (stateFile) fs.writeFileSync(stateFile, JSON.stringify(dump(root)));
  console.log(JSON.stringify({ status, tree: dump(root) }));
});
