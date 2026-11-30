/* Ordna for Premiere Pro: the logic, kept free of Premiere and file-system
   specifics so it can be tested outside Premiere. index.js wires in the real ones.

   It mirrors the Ordna project's folders as bins, imports media that is not in
   the project yet, and re-points offline clips whose files Ordna has moved.
   It never removes or renames anything. */
"use strict";

const rows = (text) => (text || "").split(/\r?\n/).filter(Boolean).map((line) => line.split("\t"));
const words = (text) => String(text || "").toLowerCase().match(/[a-z0-9]+/g) || [];

/* Does the Premiere project's name mention this Ordna project? Whole words only. */
function mentions(projectName, alias) {
  const a = words(alias), p = words(projectName), joined = a.join("");
  if (joined.length < 3) return 0;
  for (let i = 0; i + a.length <= p.length; i++) {
    if (a.every((w, j) => p[i + j] === w)) return joined.length;
  }
  for (let i = 0; i < p.length; i++) {
    if (p[i] === joined || (p[i + 1] && p[i] + p[i + 1] === joined)) return joined.length;
  }
  return 0;
}

function pickProject(indexText, hostName) {
  let best = null, bestScore = 0, active = null;
  for (const f of rows(indexText)) {
    const entry = { slug: f[0], name: f[1], code: f[2], active: f[3] === "1" };
    if (entry.active) active = entry;
    for (const alias of ((f[4] || "") + "|" + (f[1] || "")).split("|").filter(Boolean)) {
      const score = mentions(hostName, alias);
      if (score > bestScore) { best = entry; bestScore = score; }
    }
  }
  if (best) return { entry: best, how: "name" };
  if (active) return { entry: active, how: "active" };
  return null;
}

function cast(kind, item) {
  try { return kind.cast(item) || null; } catch (e) { return null; }
}

async function syncOnce(env) {
  const { ppro, io, bridge } = env;
  const status = { time: String(Math.floor(Date.now() / 1000)), error: "", imported: 0, relinked: 0, failed: 0 };
  try {
    const project = await ppro.Project.getActiveProject();
    if (!project) throw new Error("No project is open in Premiere.");
    status.project = project.name || "";
    const index = await io.read(bridge + "/index.tsv");
    if (index === null) throw new Error("Ordna has not written its lists yet. Is Ordna running?");
    const picked = pickProject(index, status.project);
    if (!picked) throw new Error('No Ordna project matches "' + status.project + '" and none is active.');
    status.matched = picked.entry.name;
    status.matched_by = picked.how;
    const list = rows(await io.read(bridge + "/projects/" + picked.entry.slug + ".tsv"));
    status.listed = list.length;
    const root = await project.getRootItem();

    const have = new Map();          // media path -> clip
    const linked = [];
    const walk = async (folder) => {
      let items = [];
      try { items = await folder.getItems(); } catch (e) { return; }
      for (const item of items) {
        const clip = cast(ppro.ClipProjectItem, item);
        let path = "";
        if (clip) { try { path = (await clip.getMediaFilePath()) || ""; } catch (e) { path = ""; } }
        if (path) { have.set(path, clip); linked.push(path); continue; }
        const sub = cast(ppro.FolderItem, item);
        if (sub) await walk(sub);
      }
    };
    await walk(root);

    /* 1. clips whose files Ordna moved */
    for (const [oldPath, newPath] of rows(await io.read(bridge + "/relink.tsv"))) {
      const clip = have.get(oldPath);
      if (!clip || !newPath || have.has(newPath)) continue;
      if (!(await io.exists(newPath)) || (await io.exists(oldPath))) continue;
      try {
        if (await clip.changeMediaFilePath(newPath, true)) {
          status.relinked += 1;
          have.set(newPath, clip);
          have.delete(oldPath);
        }
      } catch (e) { /* leave it offline rather than guess */ }
    }

    /* 2. import what is new, bin by bin */
    const wanted = new Map();
    for (const f of list) {
      const rel = f[0] || "", path = f[1];
      if (!path || have.has(path) || !(await io.exists(path))) continue;
      if (!wanted.has(rel)) wanted.set(rel, []);
      wanted.get(rel).push(path);
    }
    const binFor = async (rel) => {
      let folder = root;
      for (const part of rel.split("/").filter(Boolean)) {
        const find = async () => {
          for (const item of await folder.getItems()) {
            if (item.name === part) { const f = cast(ppro.FolderItem, item); if (f) return f; }
          }
          return null;
        };
        let next = await find();
        if (!next) {
          const parent = folder;
          project.lockedAccess(() => {
            project.executeTransaction((compound) => {
              compound.addAction(parent.createBinAction(part, true));
            }, "Ordna: add bin " + part);
          });
          next = await find();
        }
        if (!next) return null;
        folder = next;
      }
      return folder;
    };
    for (const [rel, paths] of wanted) {
      const bin = await binFor(rel);
      let ok = false;
      if (bin) { try { ok = await project.importFiles(paths, true, bin, false); } catch (e) { ok = false; } }
      if (ok) { status.imported += paths.length; linked.push(...paths); } else status.failed += paths.length;
    }
    await io.write(bridge + "/linked-premiere.tsv", linked.join("\n") + (linked.length ? "\n" : ""));
  } catch (e) {
    status.error = String((e && e.message) || e);
  }
  try {
    await io.write(bridge + "/status-premiere.tsv",
      Object.entries(status).map(([k, v]) => k + "\t" + String(v).replace(/[\t\r\n]/g, " ")).join("\n") + "\n");
  } catch (e) { /* the panel still shows the result */ }
  return status;
}

module.exports = { syncOnce, mentions, pickProject };
