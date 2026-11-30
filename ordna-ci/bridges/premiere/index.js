/* Ordna panel for Premiere Pro (UXP). Experimental: written from Adobe's
   published API, not yet run inside Premiere. If something is off, the panel
   says what, and the Ordna dashboard shows the panel as not syncing. */
"use strict";

const ppro = require("premierepro");
const fs = require("fs");
const os = require("os");
const { syncOnce } = require("./reda-core.js");

const BRIDGE = os.homedir() + "/Library/Application Support/Ordna/bridge";
const forms = (path) => ["file:" + path, "file://" + encodeURI(path), path];

const io = {
  async read(path) {
    for (const p of forms(path)) {
      try { return await fs.readFile(p, { encoding: "utf-8" }); } catch (e) { /* try the next form */ }
    }
    return null;
  },
  async write(path, text) {
    let last = null;
    for (const p of forms(path)) {
      try { await fs.writeFile(p, text, { encoding: "utf-8" }); return; } catch (e) { last = e; }
    }
    throw last;
  },
  async exists(path) {
    for (const p of forms(path)) {
      try { await fs.lstat(p); return true; } catch (e) { /* try the next form */ }
    }
    return false;
  },
};

let timer = null, busy = false;
const $ = (id) => document.getElementById(id);

async function run() {
  if (busy) return;
  busy = true;
  $("state").textContent = "Syncing…";
  const s = await syncOnce({ ppro, io, bridge: BRIDGE });
  busy = false;
  if (s.error) {
    $("state").textContent = s.error;
  } else {
    $("state").textContent = s.matched + ": " + s.imported + " imported, " + s.relinked + " relinked" +
      (s.failed ? ", " + s.failed + " could not be imported" : "") + ". " + new Date().toLocaleTimeString();
  }
}

document.addEventListener("DOMContentLoaded", () => {
  $("sync").addEventListener("click", run);
  $("keep").addEventListener("change", (e) => {
    clearInterval(timer);
    if (e.target.checked) { run(); timer = setInterval(run, 5000); }
  });
});
