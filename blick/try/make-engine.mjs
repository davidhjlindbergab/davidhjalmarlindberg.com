#!/usr/bin/env node
/* Makes blick/try/engine/, the copy of Blick's grading engine that the page /blick/try/ runs in a frame.

     node blick/try/make-engine.mjs <folder> [--version 3.4.2] [--first app|alone] [--out <folder>]

   <folder> holds the three files of a released Blick as they lie in the app (in the Mac download:
   Blick.app/Contents/Resources/app/ui): grade.html, blick-scope.js and scopes.js. Only a release that is already on
   sale goes in here: this repository is public.

   Opened by itself, grade.html is a whole grading app with its own Export. The copy must not be one. So the page is
   changed by exact replacements, each of which has to be found exactly once, and the script stops if one is not.
   That is also how the engine of a later release is dropped in: run this on its files, and mend whatever no longer
   matches. The two scripts beside the page are copied byte for byte.

   What the replacements do:
     shut      the copy shows nothing unless the try page's frame holds it; opened by itself it goes to the try page,
               and its own script does not run at all
     alone     it never takes another page for the app it lives in
     no store  it keeps nothing in the browser (no saved looks, no settings)
     no files  the PNG, JPEG and LUT downloads, Copy recipe and Save are switched off where they are done, and the
               pictures of the library are never fetched
     way in    five things the try page may ask of it: open a file, open its sample, Generate, the state it is in,
               and the frame on screen as it arrived or graded, drawn by the engine's own still renderer. It tells the
               try page when it has stopped, and the field of light of its opening is never built.
     first     The first look of a picture is made as the app makes it. Inside the app, Generate at Best first makes
               the grade that every still of the library, taken together, gives the picture (hostWantsBest, hostGrow).
               Standing alone the same page skips that and makes its first look from one still, the one whose look
               stands furthest from the frame: a bolder look, and another one each time. The copy takes the app's
               branch. What the app does next, setting the look's sliders for the clip (hostDesign), needs the app
               round it and does not happen here. --first alone leaves the page as it stands alone.
   What is left as it is, and only kept out of sight by the try page (the frame is covered, inert and hidden from
   assistive technology): the app's opening with its earlier name, its tabs and its panels. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const FILES = ['grade.html', 'blick-scope.js', 'scopes.js'];
/* the releases this script has been run on: the SHA-256 of each file as it lies in that release */
const KNOWN = {
  '3.4.2': {
    'grade.html': 'ee08e14ffa86621171206f931b5e1d69d9b0777d89efcf214f304815b9c51f22',
    'blick-scope.js': 'f14ce09f0f2f70ca28f2bf22d2ff3ec1ede7247b17f8d07f732a6dd13d42d077',
    'scopes.js': 'ee966d5ea4eb062a3a6c66de9982887ee8d611e0f6fea4f13189c74d3f37d16e'
  }
};

function stop(msg) { console.error('make-engine: ' + msg); process.exit(1); }
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

const argv = process.argv.slice(2);
let src = null, out = path.join(here, 'engine'), version = null, first = 'app';
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--out') out = path.resolve(argv[++i] || '');
  else if (argv[i] === '--version') version = argv[++i] || null;
  else if (argv[i] === '--first') first = argv[++i] || '';
  else if (!src) src = path.resolve(argv[i]);
  else stop('one folder only: ' + argv[i]);
}
if (!src) stop('give the folder that holds grade.html, blick-scope.js and scopes.js of a released Blick');
if (first !== 'app' && first !== 'alone') stop('--first is app (the first look as the app makes it) or alone (as the page makes it standing alone)');

const bytes = {}, sums = {};
for (const f of FILES) {
  const p = path.join(src, f);
  if (!fs.existsSync(p) || !fs.statSync(p).isFile()) stop(f + ' is not in ' + src);
  bytes[f] = fs.readFileSync(p); sums[f] = sha(bytes[f]);
}
const known = Object.keys(KNOWN).find((v) => FILES.every((f) => KNOWN[v][f] === sums[f])) || null;
if (version && KNOWN[version] && known !== version) stop('these are not the files of Blick ' + version + ' (their SHA-256 differ from the ones written down in this script)');
if (!version) version = known;
if (!version) stop('these files are not a release this script knows. Say which with --version, and read the result before it is published.');
if (!/^\d+\.\d+\.\d+$/.test(version)) stop('a version reads like 3.4.2, not ' + version);

let page = bytes['grade.html'].toString('utf8');
if (!Buffer.from(page, 'utf8').equals(bytes['grade.html'])) stop('grade.html is not clean UTF-8: it cannot be changed safely as text');

const done = [];
/* one exact replacement: `from` has to be in the page exactly once */
function swap(name, from, to) {
  const n = page.split(from).length - 1;
  if (n !== 1) stop('replacement "' + name + '": its place was found ' + n + ' times, not once. The engine has changed here; mend this script.');
  page = page.replace(from, () => to);
  done.push(name);
}
/* something the page relies on without changing it: it has to be there exactly once */
function has(name, text) {
  const n = page.split(text).length - 1;
  if (n !== 1) stop('"' + name + '" was found ' + n + ' times, not once. The try page relies on it; mend this script and try.js.');
}

/* ---- what the way in and the try page rely on, before anything is changed ---- */
for (const fn of ['loadFile', 'generate', 'settle', 'boot']) has('async function ' + fn, '\nasync function ' + fn + '(');
for (const fn of ['startSample', 'setPlaying', 'bindLook', 'fitFor', 'renderTo2D', 'drawGrade', 'finalPass', 'updateSource', 'lightDark', 'lookWords']) has('function ' + fn, '\nfunction ' + fn + '(');
has('gscaleFor', 'const gscaleFor=');
has('shotAt', 'const shotAt=');
has('curT', 'const curT=');
has('cur', 'const cur=()=>');
has('the still renderer, as Export uses it', "renderTo2D(W,H,(t,w,h)=>drawGrade(finalPass({target:t,w,h,mode:0,view:0,fx:1,gscale:gscaleFor(w)})));");
has('the frame as it arrived, in the shader', 'if(u_view==2 || dv<=0.0){ o=vec4(org,1.0); return; }');
has('Generate set to Best by itself', "const GENSET=(()=>{const D={count:1,wild:0},");
for (const id of ['veil', 'veilText', 'veilBar', 'status', 'statusText', 'statusBar', 'gen', 'm_strength']) has('id ' + id, 'id="' + id + '"');

/* ---- shut: nothing shows, and nothing runs, unless the try page's frame holds this page ---- */
swap('shut: the head',
  '<meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover">',
  '<meta name="robots" content="noindex"><style id="try-shut">html{display:none!important}</style><noscript><meta http-equiv="refresh" content="0;url=../"></noscript><script>\n' +
  '/* Added by blick/try/make-engine.mjs. This file is the grading engine of Blick ' + version + ' (grade.html, SHA-256\n' +
  '   ' + sums['grade.html'] + '), changed so that it runs only inside the frame of the\n' +
  '   page one folder up, /blick/try/. Opened by itself it shows nothing and goes there. Its Export, its downloads and\n' +
  '   its Save are switched off. */\n' +
  "(function(){var h=null;try{if(window.parent!==window)h=window.parent.BlickTry||null;}catch(e){h=null;}\n" +
  "if(h&&typeof h.ready==='function'&&typeof h.failed==='function'){window.__blickTry=h;var s=document.getElementById('try-shut');if(s)s.parentNode.removeChild(s);return;}\n" +
  "location.replace('../');})();\n" +
  '</script><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover">');
swap('shut: the script',
  "<script>\n(function(){\n'use strict';\n/* Inside Blick the app is the page's host",
  "<script>\n(function(){\n'use strict';\nif(!window.__blickTry)return;\n/* Inside Blick the app is the page's host");

/* ---- alone: no page round it is ever taken for the app ---- */
swap('alone',
  "const HOST=(()=>{try{const h=window.parent!==window&&window.parent.ColobriHost;return h&&h.grade?h:null;}catch(e){return null;}})();",
  'const HOST=null;');

/* ---- no store: nothing is kept in the browser ---- */
swap('no store',
  "const localStorage=HOST?HOST.store:(()=>{try{return window.localStorage;}catch(e){return{getItem:()=>null,setItem(){}};}})();",
  'const localStorage={getItem:()=>null,setItem(){}};');

/* ---- no files: each way out is switched off where it is done ---- */
swap('no files: the downloads are never offered',
  "function capabilities(){\n  if(HOST){S.downloads=HOST.downloads||null;return;}",
  "function capabilities(){\n  return;\n  if(HOST){S.downloads=HOST.downloads||null;return;}");
swap('no files: nothing is saved',
  "async function doSave(filename,data,btn){\n  try{await S.downloads.save({filename,data});",
  "async function doSave(filename,data,btn){\n  return;\n  try{await S.downloads.save({filename,data});");
swap('no files: no still',
  "async function saveStill(fmt){\n  const jpg=fmt==='jpeg',",
  "async function saveStill(fmt){\n  return;\n  const jpg=fmt==='jpeg',");
swap('no files: no LUT',
  "async function saveLut(){\n  const L0=cur(),",
  "async function saveLut(){\n  return;\n  const L0=cur(),");
swap('no files: no recipe',
  "async function copyRecipe(){\n  const L=cur();if(!L)return;",
  "async function copyRecipe(){\n  return;\n  const L=cur();if(!L)return;");
swap('no files: no saved look',
  "function toggleKeep(){if(HOST){hostKeep();return;}",
  "function toggleKeep(){return;if(HOST){hostKeep();return;}");
swap('no files: the library\'s pictures are never fetched',
  "async function wallPack(){\n  if(WALL.state!=='idle')return;WALL.state='loading';",
  "async function wallPack(){\n  return;\n  if(WALL.state!=='idle')return;WALL.state='loading';");

/* ---- first: the first look of a picture is the grade every still together gives it, as in the app ---- */
if (first === 'app') {
  has('the best grade, as the app makes it', '\nfunction hostGrow(seed,opt){');
  has('whether the best grade is still to be made', "const hostWantsBest=read=>hostWild()===0&&!read.bestGone&&!hostAll().some(L=>L.recipe&&L.recipe.all&&L.read===read);");
  swap('first: the best grade first, as in the app',
    "if(HOST&&hostWantsBest(read)){",
    "if(hostWantsBest(read)){");
}

/* ---- way in: the engine says when it has stopped, and the try page may ask five things of it ---- */
swap('way in: the engine stopped',
  "function fatal(msg){if(HOST&&HOST.failed)HOST.failed(msg);",
  "function fatal(msg){try{window.__blickTry.failed(String(msg));}catch(e){}");
swap('way in',
  "\nboot();\n})();\n</script>",
  "\n/* ---- Added by blick/try/make-engine.mjs: what the page one folder up may ask of the engine. Not part of Blick. ---- */\n" +
  "lightDark();   /* the opening's field of light is never built */\n" +
  "{const TRY=window.__blickTry,later=ok=>new Promise(r=>{const f=()=>{if(ok())r();else setTimeout(f,60);};f();});\n" +
  "const free=()=>later(()=>!S.busy),idle=()=>later(()=>!S.busy&&!S.cooking);\n" +
  "const api={version:'" + version + "',first:'" + first + "',\n" +
  "  /* what the file field and a drop call. It settles when the picture is read and Generate has run on it, or when the file was refused. */\n" +
  "  async open(file){await free();return loadFile(file);},\n" +
  "  /* the clip the engine carries */\n" +
  "  async sample(){await free();startSample();return idle();},\n" +
  "  /* what the Generate button and G call: one more look, with Generate as it is set (Looks 1, Experimental at Best) */\n" +
  "  generate(){return generate();},\n" +
  "  state(){const L=cur(),has=!!(L&&L.tone);return{busy:!!S.busy,cooking:!!S.cooking,kind:S.kind,w:S.w,h:S.h,rev:S.srcRev,looks:S.looks.length,look:has?String(L.name):'',say:has?String(lookWords(L).say||''):''};},\n" +
  "  /* The frame on screen at the picture's own size, or narrower, in a canvas: view 0 with the whole look, view 2 as it\n" +
  "     arrived. It is the pass Export's still is made with (saveStill), so both come from the engine and from one frame. */\n" +
  "  async frame(view,maxW){\n" +
  "    const L=cur();if(!gl||!L||!L.tone||S.busy||S.cooking)return null;\n" +
  "    setPlaying(false);await settle();\n" +
  "    if(cur()!==L||S.busy||S.cooking)return null;\n" +
  "    const W=Math.max(2,Math.min(S.w,Math.round(+maxW)||S.w)),H=Math.max(2,Math.round(S.h*W/S.w));\n" +
  "    try{bindLook(L,fitFor(L,shotAt(curT())));updateSource();\n" +
  "      return renderTo2D(W,H,(t,w,h)=>drawGrade(finalPass({target:t,w,h,mode:0,view:view===2?2:0,fx:1,gscale:gscaleFor(w)})));}\n" +
  "    catch(e){return null;}finally{S.dirty=true;}\n" +
  "  }};\n" +
  "boot().then(()=>{try{TRY.ready(api);}catch(e){}});}\n" +
  "})();\n</script>");

/* ---- write ---- */
fs.mkdirSync(out, { recursive: true });
const made = { 'grade.html': Buffer.from(page, 'utf8'), 'blick-scope.js': bytes['blick-scope.js'], 'scopes.js': bytes['scopes.js'] };
for (const f of FILES) fs.writeFileSync(path.join(out, f), made[f]);

console.log('Blick ' + version + (known ? '' : ' (not a release this script knows: read the result before it is published)') + ', the first look ' + (first === 'app' ? 'as the app makes it' : 'as the page makes it standing alone'));
console.log('from ' + src);
for (const f of FILES) console.log('  ' + sums[f] + '  ' + f + '  ' + bytes[f].length + ' bytes');
console.log(done.length + ' replacements in grade.html, each found exactly once:');
for (const d of done) console.log('  ' + d);
console.log('to ' + out);
for (const f of FILES) console.log('  ' + sha(made[f]) + '  ' + f + '  ' + made[f].length + ' bytes' + (made[f].equals(bytes[f]) ? '  (unchanged)' : ''));
