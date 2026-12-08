/* Sortopus's mascot: an octopus. Eight arms, because Sortopus keeps many things in hand at once.
   Drawn here once, so the sidebar, the setup, Home and the empty screens all show the same
   animal. Its mood says what Sortopus is doing: idle, working (files in hand), asking (one file
   held up), happy, asleep (paused), worry.

   It is alive all the time, and nothing in it is a canned loop. Every frame each arm is bent anew,
   joint by joint, so an arm keeps its length and truly curls; slow waves run from the body out to
   the tips, a breath opens and closes the arms, and everything that changes (coming near, a mood,
   a press) goes through a spring, so nothing starts, stops or snaps. On top of that sit the
   gestures (throwing, catching, eating), each of which begins and ends at rest, and the poses of
   a mood, which ease from one to the next. */
"use strict";

const OCTO_NS = "http://www.w3.org/2000/svg";
const OCTO_MOODS = ["idle", "working", "asking", "happy", "asleep", "worry"];
const OCTO_HEAD = "M60 11C80 11 93 27 93 44C93 59 81 69 60 69C39 69 27 59 27 44C27 27 40 11 60 11Z";
/* Tapered outlines, back row first. Made by macos/octopus.py; do not edit by hand. */
const OCTO_ARMS = [
  { name: "a", d: "M33.4 51.0L32.4 52.1L31.4 53.1L30.2 54.0L29.1 54.8L27.9 55.5L26.7 56.1L25.4 56.5L24.2 56.9L23.0 57.1L21.8 57.3L20.7 57.3L19.6 57.2L18.6 57.0L17.6 56.7L16.7 56.3L15.9 55.8L15.1 55.1L14.4 54.3L13.8 53.4L13.2 52.3L12.8 50.9L12.6 49.4L12.5 47.7L12.6 45.8L12.9 43.7L13.4 41.5L13.5 40.9L13.3 40.3L13.0 39.9L12.5 39.6L11.9 39.5L11.3 39.7L10.9 40.0L10.6 40.5L9.7 42.9L9.1 45.3L8.7 47.5L8.5 49.6L8.6 51.5L8.8 53.4L9.3 55.2L10.0 56.9L10.9 58.4L12.0 59.8L13.2 61.1L14.6 62.1L16.2 63.0L17.8 63.7L19.6 64.2L21.4 64.6L23.2 64.8L25.1 64.8L27.1 64.6L29.0 64.3L31.0 63.8L33.0 63.2L34.9 62.4L36.9 61.4L38.8 60.3L40.6 59.0Z", root: [37, 55], dir: 1, back: true, tile: [12.5, 36.5, -8] },
  { name: "c", d: "M40.6 64.7L40.7 66.6L40.6 68.6L40.5 70.5L40.2 72.4L39.8 74.3L39.4 76.1L38.8 77.9L38.2 79.6L37.5 81.3L36.7 82.9L35.9 84.4L35.0 85.8L34.0 87.2L33.0 88.4L31.9 89.6L30.8 90.6L29.6 91.5L28.4 92.3L27.2 93.0L26.0 93.5L24.7 93.9L23.3 94.2L22.0 94.3L20.5 94.3L19.1 94.0L17.6 93.6L17.0 93.5L16.4 93.6L16.0 93.9L15.6 94.4L15.5 95.0L15.6 95.6L15.9 96.0L16.4 96.4L18.1 97.1L19.9 97.7L21.7 98.1L23.5 98.2L25.3 98.2L27.1 97.9L28.9 97.5L30.7 96.9L32.4 96.1L34.0 95.2L35.7 94.1L37.2 92.9L38.8 91.6L40.2 90.1L41.6 88.5L42.9 86.8L44.2 85.0L45.3 83.1L46.4 81.1L47.4 79.1L48.3 76.9L49.1 74.7L49.8 72.4L50.4 70.1L51.0 67.7L51.4 65.3Z", root: [46, 65], dir: 1, back: true, tile: [14.5, 91.5, -16] },
  { name: "a", d: "M79.4 59.0L81.2 60.3L83.1 61.4L85.1 62.4L87.0 63.2L89.0 63.8L91.0 64.3L92.9 64.6L94.9 64.8L96.8 64.8L98.6 64.6L100.4 64.2L102.2 63.7L103.8 63.0L105.4 62.1L106.8 61.1L108.0 59.8L109.1 58.4L110.0 56.9L110.7 55.2L111.2 53.4L111.4 51.5L111.5 49.6L111.3 47.5L110.9 45.3L110.3 42.9L109.4 40.5L109.1 40.0L108.7 39.7L108.1 39.5L107.5 39.6L107.0 39.9L106.7 40.3L106.5 40.9L106.6 41.5L107.1 43.7L107.4 45.8L107.5 47.7L107.4 49.4L107.2 50.9L106.8 52.3L106.2 53.4L105.6 54.3L104.9 55.1L104.1 55.8L103.3 56.3L102.4 56.7L101.4 57.0L100.4 57.2L99.3 57.3L98.2 57.3L97.0 57.1L95.8 56.9L94.6 56.5L93.3 56.1L92.1 55.5L90.9 54.8L89.8 54.0L88.6 53.1L87.6 52.1L86.6 51.0Z", root: [83, 55], dir: -1, back: true, tile: [107.5, 36.5, 8] },
  { name: "c", d: "M68.6 65.3L69.0 67.7L69.6 70.1L70.2 72.4L70.9 74.7L71.7 76.9L72.6 79.1L73.6 81.1L74.7 83.1L75.8 85.0L77.1 86.8L78.4 88.5L79.8 90.1L81.2 91.6L82.8 92.9L84.3 94.1L86.0 95.2L87.6 96.1L89.3 96.9L91.1 97.5L92.9 97.9L94.7 98.2L96.5 98.2L98.3 98.1L100.1 97.7L101.9 97.1L103.6 96.4L104.1 96.0L104.4 95.6L104.5 95.0L104.4 94.4L104.0 93.9L103.6 93.6L103.0 93.5L102.4 93.6L100.9 94.0L99.5 94.3L98.0 94.3L96.7 94.2L95.3 93.9L94.0 93.5L92.8 93.0L91.6 92.3L90.4 91.5L89.2 90.6L88.1 89.6L87.0 88.4L86.0 87.2L85.0 85.8L84.1 84.4L83.3 82.9L82.5 81.3L81.8 79.6L81.2 77.9L80.6 76.1L80.2 74.3L79.8 72.4L79.5 70.5L79.4 68.6L79.3 66.6L79.4 64.7Z", root: [74, 65], dir: -1, back: true, tile: [105.5, 91.5, 16] },
  { name: "b", d: "M34.0 58.9L33.4 60.9L32.6 62.8L31.8 64.6L30.9 66.3L29.9 67.9L28.8 69.4L27.7 70.8L26.6 72.1L25.4 73.2L24.2 74.2L23.0 75.2L21.8 75.9L20.6 76.6L19.5 77.1L18.3 77.5L17.2 77.7L16.1 77.9L15.1 77.8L14.0 77.7L13.0 77.4L12.0 76.9L11.0 76.3L10.0 75.4L9.1 74.3L8.2 73.0L7.4 71.5L7.1 71.0L6.6 70.6L6.1 70.5L5.5 70.6L5.0 70.9L4.6 71.4L4.5 71.9L4.6 72.5L5.3 74.5L6.1 76.2L7.1 77.8L8.2 79.2L9.5 80.4L10.9 81.4L12.4 82.2L14.0 82.8L15.7 83.2L17.4 83.4L19.2 83.3L21.0 83.1L22.9 82.7L24.7 82.1L26.5 81.3L28.3 80.4L30.1 79.3L31.8 78.0L33.5 76.6L35.2 75.1L36.8 73.4L38.4 71.6L39.9 69.7L41.3 67.6L42.7 65.4L44.0 63.1Z", root: [39, 61], dir: 1, back: false, tile: null },
  { name: "d", d: "M49.6 66.3L49.9 68.3L50.1 70.4L50.3 72.4L50.4 74.5L50.4 76.5L50.3 78.6L50.2 80.6L50.0 82.6L49.8 84.5L49.5 86.4L49.1 88.3L48.7 90.1L48.2 91.8L47.7 93.5L47.1 95.1L46.4 96.6L45.7 98.1L45.0 99.4L44.1 100.7L43.3 101.8L42.3 102.9L41.3 103.8L40.3 104.7L39.1 105.4L37.9 106.0L36.7 106.5L36.1 106.8L35.7 107.2L35.5 107.8L35.5 108.3L35.8 108.9L36.2 109.3L36.8 109.5L37.3 109.5L39.0 109.1L40.6 108.6L42.2 107.9L43.7 107.1L45.1 106.1L46.5 105.0L47.8 103.8L49.1 102.4L50.2 101.0L51.3 99.4L52.4 97.7L53.4 96.0L54.3 94.2L55.1 92.3L55.9 90.3L56.6 88.3L57.3 86.2L57.8 84.0L58.4 81.8L58.8 79.6L59.2 77.3L59.6 75.1L59.8 72.7L60.1 70.4L60.2 68.1L60.4 65.7Z", root: [55, 66], dir: 1, back: false, tile: null },
  { name: "b", d: "M76.0 63.1L77.3 65.4L78.7 67.6L80.1 69.7L81.6 71.6L83.2 73.4L84.8 75.1L86.5 76.6L88.2 78.0L89.9 79.3L91.7 80.4L93.5 81.3L95.3 82.1L97.1 82.7L99.0 83.1L100.8 83.3L102.6 83.4L104.3 83.2L106.0 82.8L107.6 82.2L109.1 81.4L110.5 80.4L111.8 79.2L112.9 77.8L113.9 76.2L114.7 74.5L115.4 72.5L115.5 71.9L115.4 71.4L115.0 70.9L114.5 70.6L113.9 70.5L113.4 70.6L112.9 71.0L112.6 71.5L111.8 73.0L110.9 74.3L110.0 75.4L109.0 76.3L108.0 76.9L107.0 77.4L106.0 77.7L104.9 77.8L103.9 77.9L102.8 77.7L101.7 77.5L100.5 77.1L99.4 76.6L98.2 75.9L97.0 75.2L95.8 74.2L94.6 73.2L93.4 72.1L92.3 70.8L91.2 69.4L90.1 67.9L89.1 66.3L88.2 64.6L87.4 62.8L86.6 60.9L86.0 58.9Z", root: [81, 61], dir: -1, back: false, tile: null },
  { name: "d", d: "M59.6 65.7L59.8 68.1L59.9 70.4L60.2 72.7L60.4 75.1L60.8 77.3L61.2 79.6L61.6 81.8L62.2 84.0L62.7 86.2L63.4 88.3L64.1 90.3L64.9 92.3L65.7 94.2L66.6 96.0L67.6 97.7L68.7 99.4L69.8 101.0L70.9 102.4L72.2 103.8L73.5 105.0L74.9 106.1L76.3 107.1L77.8 107.9L79.4 108.6L81.0 109.1L82.7 109.5L83.2 109.5L83.8 109.3L84.2 108.9L84.5 108.3L84.5 107.8L84.3 107.2L83.9 106.8L83.3 106.5L82.1 106.0L80.9 105.4L79.7 104.7L78.7 103.8L77.7 102.9L76.7 101.8L75.9 100.7L75.0 99.4L74.3 98.1L73.6 96.6L72.9 95.1L72.3 93.5L71.8 91.8L71.3 90.1L70.9 88.3L70.5 86.4L70.2 84.5L70.0 82.6L69.8 80.6L69.7 78.6L69.6 76.5L69.6 74.5L69.7 72.4L69.9 70.4L70.1 68.3L70.4 66.3Z", root: [65, 66], dir: -1, back: false, tile: null }
];
/* The line down the middle of each arm on the left side (the right mirrors it), and the order
   of the arms around the body, which is the way a wave runs through them. */
const OCTO_SPINE = { a: [[37, 55], [25, 66], [5, 62], [12, 41]], c: [[46, 65], [45, 84], [31, 101], [17, 95]],
  b: [[39, 61], [31, 80], [12, 88], [6, 72]], d: [[55, 66], [56, 85], [50, 105], [37, 108]] };
const OCTO_ROUND = { a1: 0, b1: 1, c1: 2, d1: 3, "d-1": 4, "c-1": 5, "b-1": 6, "a-1": 7 };
const OCTO_N = 26;
let octoCount = 0;

/* Points along an arm's middle line, each with the direction across it. */
function octoSpine(name, dir) {
  const c = OCTO_SPINE[name].map((p) => [dir > 0 ? p[0] : 120 - p[0], p[1]]), out = [];
  for (let i = 0; i <= OCTO_N; i++) {
    const t = i / OCTO_N, u = 1 - t;
    const x = u * u * u * c[0][0] + 3 * u * u * t * c[1][0] + 3 * u * t * t * c[2][0] + t * t * t * c[3][0];
    const y = u * u * u * c[0][1] + 3 * u * u * t * c[1][1] + 3 * u * t * t * c[2][1] + t * t * t * c[3][1];
    const dx = 3 * u * u * (c[1][0] - c[0][0]) + 6 * u * t * (c[2][0] - c[1][0]) + 3 * t * t * (c[3][0] - c[2][0]);
    const dy = 3 * u * u * (c[1][1] - c[0][1]) + 6 * u * t * (c[2][1] - c[1][1]) + 3 * t * t * (c[3][1] - c[2][1]);
    const m = Math.hypot(dx, dy) || 1;
    out.push({ x, y, nx: -dy / m, ny: dx / m, s: t });
  }
  return out;
}

/* The tapered outline around a middle line that has been bent. */
function octoOutline(pts) {
  const L = [], R = [], n = pts.length - 1;
  let ang = 0;
  for (let i = 0; i <= n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], m = Math.hypot(dx, dy) || 1, w = 5.4 - 3.9 * Math.pow(i / n, 0.85);
    L.push((pts[i][0] - dy / m * w).toFixed(1) + " " + (pts[i][1] + dx / m * w).toFixed(1));
    R.push((pts[i][0] + dy / m * w).toFixed(1) + " " + (pts[i][1] - dx / m * w).toFixed(1));
    if (i === n) ang = Math.atan2(dy, dx);
  }
  const cap = [];
  for (let k = 3; k >= -3; k--) cap.push((pts[n][0] + 1.5 * Math.cos(ang + Math.PI / 8 * k)).toFixed(1) + " " + (pts[n][1] + 1.5 * Math.sin(ang + Math.PI / 8 * k)).toFixed(1));
  return "M" + L.concat(cap, R.reverse()).join("L") + "Z";
}

function sv(tag, attrs, ...kids) {
  const e = document.createElementNS(OCTO_NS, tag);
  for (const k in attrs || {}) e.setAttribute(k, attrs[k]);
  for (const kid of kids) if (kid) e.append(kid);
  return e;
}

/* One file in an arm: a gold tile. The outer group places it; the inner one pops it in and out. */
function octoTile(t) {
  return sv("g", { transform: "translate(" + t[0] + " " + t[1] + ") rotate(" + t[2] + ")" },
    sv("g", { class: "tile" },
      sv("rect", { x: -7.5, y: -6.4, width: 15, height: 15, rx: 4.2, class: "tile-side" }),
      sv("rect", { x: -7.5, y: -7.8, width: 15, height: 15, rx: 4.2, class: "tile-top" })));
}

/* size in px; mood one of OCTO_MOODS; opts.tiles: hold files whatever the mood; opts.still: never moves. */
function octo(size, mood, opts) {
  const id = "octo" + (++octoCount);
  const parts = { arms: [] };
  const arms = OCTO_ARMS.map((a, i) => {
    const inner = sv("g", { class: "arm n" + (i % 4) }, sv("path", { d: a.d, class: "limb" }), a.tile ? octoTile(a.tile) : null);
    const act = sv("g", { class: "act" }, inner);
    const pose = sv("g", { class: "pose " + (a.back ? "back" : "front") + (a.dir > 0 ? " left" : " right") + " " + a.name }, act);
    for (const g of [inner, act, pose]) g.style.transformOrigin = a.root[0] + "px " + a.root[1] + "px";   // through the style object: the page allows no style attributes
    const limb = inner.querySelector(".limb"), tile = inner.querySelector(".tile");
    parts.arms.push(Object.assign({ name: a.name, dir: a.dir, pose, act, tile, limb, rest: a.d, turn: OCTO_ROUND[a.name + a.dir],
      holder: tile ? tile.parentNode : null, at: a.tile }, octoChain(a.name, a.dir, a.tile)));
    return pose;
  });
  parts.mouth = sv("ellipse", { cx: 60, cy: 58.6, rx: 5.6, ry: 6.6, class: "mouth-open" });
  parts.eyeOpen = sv("g", { class: "eye-open" },
    sv("ellipse", { cx: 48.5, cy: 49, rx: 3.3, ry: 4.2 }), sv("ellipse", { cx: 71.5, cy: 49, rx: 3.3, ry: 4.2 }));
  parts.look = sv("g", { class: "look" }, parts.eyeOpen,
    sv("g", { class: "eye-shut" },
      sv("path", { d: "M45 49.5q4 3.6 8 0" }), sv("path", { d: "M67 49.5q4 3.6 8 0" })));
  parts.body = sv("g", { class: "body" },
    sv("path", { d: OCTO_HEAD, fill: "url(#" + id + ")" }),
    sv("ellipse", { cx: 46, cy: 26, rx: 10, ry: 4.6, class: "shine", transform: "rotate(-32 46 26)" }),
    sv("g", { class: "eyes" }, parts.look),
    sv("path", { class: "mouth", d: "M55.5 57.5q4.5 3.4 9 0" }),
    parts.mouth);
  parts.bodyPlay = sv("g", { class: "body-play" }, parts.body);
  parts.bodyAct = sv("g", { class: "body-act" }, parts.bodyPlay);
  const svg = sv("svg", { viewBox: "0 0 120 120", "aria-hidden": "true", focusable: "false" },
    sv("defs", {},
      sv("linearGradient", { id, x1: "0.2", y1: "0", x2: "0.8", y2: "1" },
        sv("stop", { offset: "0", class: "skin-a" }), sv("stop", { offset: "1", class: "skin-b" }))),
    sv("g", { class: "all" },
      sv("g", { class: "arms" }, sv("ellipse", { cx: 60, cy: 59, rx: 24, ry: 10, class: "skirt" }), ...arms),   // what the arms grow from: the head can never part from them
      sv("g", { class: "body-pose" }, parts.bodyAct)));
  parts.all = svg.lastChild;
  const box = document.createElement("span");
  box.className = "octo";
  box.style.width = box.style.height = size + "px";
  box.append(svg);
  box.octo = parts;
  parts.still = !!(opts && opts.still);
  octoMood(box, mood, opts);
  return box;
}

const octoStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function octoMood(box, mood, opts) {
  if (!box || !box.octo) return;
  const m = OCTO_MOODS.includes(mood) ? mood : "idle";
  if (opts) box.dataset.tiles = opts.tiles ? "1" : "";
  const keep = ["glad", "eating"].filter((c) => box.classList.contains(c)).map((c) => " " + c).join("");
  box.className = "octo " + m + (box.dataset.tiles ? " tiles" : "") + (parseFloat(box.style.width) < 44 ? " small" : "") + keep;
  box.dataset.mood = m;
  octoAlive(box);
}

/* ---- alive --------------------------------------------------------------------------------------
   An arm is a chain of short joints. At rest each joint has the heading the drawing gave it; alive,
   every heading is turned a little, more toward the tip, and the chain is laid out again from the
   root. That keeps the arm's length, so it curls and uncurls instead of stretching. */
function octoChain(name, dir, tileAt) {
  const pts = octoSpine(name, dir), len = [], head = [];
  for (let i = 0; i < OCTO_N; i++) {
    len.push(Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y));
    head.push(Math.atan2(pts[i + 1].y - pts[i].y, pts[i + 1].x - pts[i].x));
  }
  let grip = null;                               // where the file sits, as seen from the tip
  if (tileAt) {
    const tip = pts[OCTO_N], h = head[OCTO_N - 1], dx = tileAt[0] - tip.x, dy = tileAt[1] - tip.y;
    grip = [dx * Math.cos(-h) - dy * Math.sin(-h), dx * Math.sin(-h) + dy * Math.cos(-h), h];
  }
  return { root: [pts[0].x, pts[0].y], len, head, grip, whip: [{ x: 0, v: 0 }, { x: 0, v: 0 }, { x: 0, v: 0 }], calm: { x: 0, v: 0 }, calmTo: 0, carry: { x: 0, v: 0 } };
}

/* A spring: x goes toward `to`, w is how fast (rad/s), z how damped (1 = no overshoot). */
function octoSpring(s, to, dt, w, z) {
  const n = dt > 0.02 ? 2 : 1, h = dt / n;
  for (let i = 0; i < n; i++) { s.v += (-w * w * (s.x - to) - 2 * z * w * s.v) * h; s.x += s.v * h; }
  return s.x;
}

/* What each mood asks of the body: how lively, how fast, how much the arms hang, how busy they are. */
const OCTO_WAYS = { idle: [0.46, 1, 0, 0], working: [0.7, 1.12, 0, 1], asking: [0.5, 1, 0, 0], happy: [0.7, 1.1, 0, 0], asleep: [0.2, 0.52, 1, 0], worry: [0.56, 1.22, 0.25, 0] };
const OCTO_LIVE = new Set();
const OCTO_PTR = { x: 0, y: 0, at: -1e9 };
let octoRaf = 0, octoLast = 0;

function octoFlow(box) {
  const P = box.octo;
  if (!P.flow) {
    const seed = octoCount * 2.399;              // so two animals on one page never move as one
    P.flow = { t: seed * 3, wave: seed, breath: seed * 0.7, work: seed, excite: 0, think: false, born: performance.now(), seen: 0,
      energy: { x: 0.46, v: 0 }, speed: { x: 1, v: 0 }, droop: { x: 0, v: 0 }, busy: { x: 0, v: 0 }, lift: { x: 0, v: 0 }, squash: { x: 0, v: 0 },
      lean: { x: 0, v: 0 }, gx: 0, gy: 0, blink: -1, blinkAt: 1.5 + (seed % 3), kicks: [] };
  }
  return P.flow;
}
function octoAlive(box) {
  if (!box || !box.octo || box.octo.still || octoStill()) return;
  octoFlow(box);
  OCTO_LIVE.add(box);
  if (!octoRaf && !document.hidden) { octoLast = performance.now(); octoRaf = requestAnimationFrame(octoFrame); }
}
function octoFrame(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - octoLast) / 1000));
  octoLast = now;
  for (const box of OCTO_LIVE) {
    const f = box.octo.flow;
    if (!box.isConnected) {                      // taken off the page: forgotten, unless it was only just made
      if (f.seen ? now - f.seen > 3000 : now - f.born > 10000) OCTO_LIVE.delete(box);
      continue;
    }
    f.seen = now;
    octoStep(box, dt, now);
  }
  octoRaf = OCTO_LIVE.size && !document.hidden ? requestAnimationFrame(octoFrame) : 0;
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && OCTO_LIVE.size && !octoRaf) { octoLast = performance.now(); octoRaf = requestAnimationFrame(octoFrame); } });
window.addEventListener("pointermove", (e) => { OCTO_PTR.x = e.clientX; OCTO_PTR.y = e.clientY; OCTO_PTR.at = performance.now(); }, { passive: true });

function octoStep(box, dt, now) {
  const P = box.octo, f = P.flow, r = box.getBoundingClientRect();
  if (!r.width || r.bottom < -40 || r.top > window.innerHeight + 40) return;      // hidden or out of sight: nothing to draw
  const way = OCTO_WAYS[box.dataset.mood] || OCTO_WAYS.idle;
  const excite = Math.max(f.excite, f.think ? 0.55 : 0);
  const E = Math.max(0, octoSpring(f.energy, way[0] + 0.52 * excite, dt, 3.1, 1));
  const speed = octoSpring(f.speed, way[1], dt, 2.2, 1), droop = octoSpring(f.droop, way[2], dt, 2.2, 1), busy = octoSpring(f.busy, way[3], dt, 2.6, 1);
  const lift = octoSpring(f.lift, excite, dt, 4.2, 0.72);
  const squash = octoSpring(f.squash, 0, dt, 15.5, 0.3);
  f.t += dt;
  f.wave += dt * (1.12 + 0.3 * Math.min(1.2, E)) * speed;     // one wave takes five seconds to run out an arm; a little quicker when lively
  f.breath += dt * 0.92 * speed;
  f.work += dt * 4.4 * busy;
  const B = Math.sin(f.breath), B2 = Math.sin(f.breath - 1.05);

  // where it looks: at the pointer when that moved lately, around the room when not, up into its thoughts when asked something
  let gx, gy, near = 0;
  if (f.think) { gx = 1.9 * Math.cos(f.t * 1.25); gy = -2.1 + 0.6 * Math.sin(f.t * 1.25); }
  else if (now - OCTO_PTR.at < 3200) {
    const dx = OCTO_PTR.x - (r.left + r.width / 2), dy = OCTO_PTR.y - (r.top + r.height * 0.42), d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 170) * 2.7;
    gx = dx / d * k; gy = dy / d * k * 0.8;
    near = Math.max(0, 1 - d / 420);
  } else { gx = 1.3 * Math.sin(f.t * 0.29) + 0.5 * Math.sin(f.t * 0.83); gy = 0.5 * Math.sin(f.t * 0.21 + 1) - 0.2; }
  const ease = 1 - Math.exp(-dt / 0.17);
  f.gx += (gx - f.gx) * ease; f.gy += (gy - f.gy) * ease;
  P.look.style.transform = "translate(" + f.gx.toFixed(2) + "px," + f.gy.toFixed(2) + "px)";
  const lean = octoSpring(f.lean, (f.gx / 2.7) * (0.35 + 0.65 * Math.max(excite, near)), dt, 3.4, 0.8);

  // a blink now and then; sometimes two
  if (f.blink < 0 && f.t >= f.blinkAt) { f.blink = 0; f.blinkAt = f.t + (Math.random() < 0.22 ? 0.34 : 2.4 + Math.random() * 4.2); }
  let lid = 1;
  if (f.blink >= 0) { f.blink += dt / 0.17; if (f.blink >= 1) f.blink = -1; else lid = 1 - 0.93 * Math.pow(Math.sin(Math.PI * f.blink), 0.8); }
  const big = box.classList.contains("small") ? 1.3 : 1;
  P.eyeOpen.style.transform = "scale(" + big + "," + (big * lid).toFixed(3) + ")";

  // the body breathes, and floats a moment after each breath, as if the breath had pushed it
  const breath = 0.013 + 0.007 * E;
  P.body.style.transform = "scale(" + (1 + breath * 0.8 * B + squash * 0.9).toFixed(4) + "," + (1 - breath * B - squash).toFixed(4) + ")";
  P.all.style.transform = "translate(" + (0.5 * Math.sin(f.wave * 0.31 + 2) + lean * 0.9).toFixed(2) + "px," +
    (-(0.9 + 0.8 * E) * B2 - 2.3 * lift + 1.4 * droop + squash * 9).toFixed(2) + "px) rotate(" + (1.1 * Math.sin(f.wave * 0.43) * (1 - 0.6 * droop) + 2.1 * lean).toFixed(2) + "deg)";

  // pushes: a press, a catch, a swallow. Each is given over a few frames, not in one, so even a flick has a soft start
  for (let i = f.kicks.length - 1; i >= 0; i--) {
    const k = f.kicks[i];
    if (f.t < k.at) continue;
    const part = Math.min(k.left, k.push * dt / k.over);
    k.to.v += part * k.sign; k.left -= part;
    if (k.left <= 1e-6) f.kicks.splice(i, 1);
  }

  const mood = box.dataset.mood, tiles = !!box.dataset.tiles;
  for (const arm of P.arms) {
    // the flick travels: the root moves first, the middle follows it, the tip follows the middle and swings past
    const w0 = octoSpring(arm.whip[0], 0, dt, 11.5, 0.46), w1 = octoSpring(arm.whip[1], w0 * 1.25, dt, 8.6, 0.4), w2 = octoSpring(arm.whip[2], w1 * 1.35, dt, 6.8, 0.36);
    // an arm with a file in it carries it: steadier, and held a little out from the body so the file is always in view
    const holds = arm.holder && (mood === "working" || (arm.name === "a" && (tiles || (mood === "asking" && arm.dir < 0))));
    const carry = octoSpring(arm.carry, holds ? 1 : 0, dt, 5, 1);
    const quiet = (1 - 0.8 * octoSpring(arm.calm, arm.calmTo, dt, 7, 1)) * (1 - 0.5 * carry);
    const ph = arm.turn * 0.785, amp = E * quiet;
    const root = arm.dir * ((0.05 + 0.04 * E) * B * (1 - 0.7 * droop) + 0.07 * lift - 0.15 * droop + 0.1 * carry) - 0.085 * lean;
    const swing = busy * 0.2 * quiet;
    const pts = [arm.root.slice()];
    let x = arm.root[0], y = arm.root[1], turn = 0;
    for (let i = 0; i < OCTO_N; i++) {
      const s = (i + 0.5) / OCTO_N, s2 = s * s;
      turn = root
        + arm.dir * (amp * (0.05 + 0.62 * Math.pow(s, 1.3)) * Math.sin(f.wave - 3.3 * s - ph)                       // the long wave, out from the body
          + amp * 0.2 * s2 * Math.sin(f.wave * 1.618 - 5.2 * s + ph * 1.9 + 1)                                      // a second, never in step with the first
          + amp * 0.1 * s2 * s * Math.sin(f.wave * 2.71 - 7 * s - ph * 0.6)                                         // a shiver at the very tip
          - droop * 0.26 * s
          + swing * (0.5 + 0.5 * s) * Math.sin(f.work - 1.3 * s - arm.turn * 2.356)
          + w0 * (1 - s) * (1 - s) + w1 * 2 * s * (1 - s) + w2 * s2)
        - 0.05 * lean * s;
      const h = arm.head[i] + turn;
      x += arm.len[i] * Math.cos(h); y += arm.len[i] * Math.sin(h);
      pts.push([x, y]);
    }
    arm.limb.setAttribute("d", octoOutline(pts));
    if (arm.holder) {
      const h = arm.head[OCTO_N - 1] + turn, g = arm.grip, c = Math.cos(h), sn = Math.sin(h);
      arm.holder.setAttribute("transform", "translate(" + (x + g[0] * c - g[1] * sn).toFixed(2) + " " + (y + g[0] * sn + g[1] * c).toFixed(2) + ") rotate(" + (arm.at[2] + (h - g[2]) * 57.2958).toFixed(1) + ")");
    }
  }
}

/* Push a spring: `push` of speed, spread over `over` seconds, starting `wait` seconds from now. */
function octoPush(box, to, push, wait, over) {
  const f = box.octo.flow;
  if (f) f.kicks.push({ to, at: f.t + (wait || 0), push: Math.abs(push), left: Math.abs(push), sign: push < 0 ? -1 : 1, over: over || 0.07 });
}

/* How excited it is: 0 left alone, 1 you are right there. It swells and settles; it never jumps. */
function octoEnergy(box, target) { if (box && box.octo) { octoAlive(box); if (box.octo.flow) box.octo.flow.excite = Math.max(0, Math.min(1, target)); } }
/* The eyes follow the pointer by themselves; kept so older callers still work. */
function octoLook(box) { if (box && box.octo) octoAlive(box); }
/* Thinking about what you asked: the eyes go up and round. */
function octoThink(box, on) { if (box && box.octo) { octoAlive(box); if (box.octo.flow) box.octo.flow.think = !!on; } }
/* A hand that is busy with a gesture keeps still otherwise, so the gesture reads. */
function octoCalm(arms, ms) {
  for (const a of arms) { a.calmTo = 1; clearTimeout(a.calmT); a.calmT = setTimeout(() => { a.calmTo = 0; }, ms); }
}

const octoHands = (box) => [box.octo.arms.find((a) => a.name === "a" && a.dir > 0), box.octo.arms.find((a) => a.name === "a" && a.dir < 0)];
const octoSpot = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width]; };
const rot = (deg) => ({ transform: "rotate(" + deg + "deg)" });

/* Pressed: the body gives like something soft, and a flick runs round the arms and out to their tips. */
function octoPoke(box, free) {
  if (!box || !box.octo) return;
  box.classList.add("glad");
  setTimeout(() => box.classList.remove("glad"), 560);
  if (octoStill() || box.octo.still) return;
  octoAlive(box);
  const f = box.octo.flow;
  if (!f) return;
  octoPush(box, f.squash, 1.2, 0, 0.06);         // pushes, not jumps: the springs take it from here
  octoPush(box, f.energy, 1.5, 0, 0.2);
  octoPush(box, f.lift, 2.4, 0.08, 0.12);
  for (const arm of box.octo.arms) {             // each arm a moment after the one beside it: the flick runs round the body
    if (free === false && arm.calmTo) continue;
    octoPush(box, arm.whip[0], 4.8 + 0.9 * Math.sin(arm.turn * 1.7), 0.035 * arm.turn, 0.08);
  }
}

/* A glad moment: eyes closed, a small smile, a lift, and the arms fly up. Begins and ends at rest. */
function octoCheer(box) {
  if (!box || !box.octo || box.classList.contains("glad")) return;
  box.classList.add("glad");
  setTimeout(() => box.classList.remove("glad"), 1100);
  if (octoStill() || box.octo.still) return;
  octoAlive(box);
  const f = box.octo.flow;
  if (!f) return;
  octoPush(box, f.lift, 5.5, 0, 0.12); octoPush(box, f.squash, -0.55, 0, 0.1); octoPush(box, f.energy, 1.2, 0, 0.2);
  for (const arm of box.octo.arms) octoPush(box, arm.whip[0], 5.2, 0.02 * arm.turn, 0.09);
}

/* Throw n files, one hand after the other: the arm draws back with the file in it, whips
   forward and lets go. release(i, [x, y, size]) is called at the instant file i leaves the hand,
   with where it is on screen, so whatever flies on from there starts exactly in the hand. */
function octoThrow(box, n, release) {
  const P = box.octo, hands = octoHands(box), beat = 340, at = 0.56;
  let total = 0;
  hands.forEach((hand, h) => {
    const k = Math.ceil((n - h) / 2);
    if (k <= 0) return;
    const start = h * (beat / 2), length = k * beat + 300, frames = [Object.assign(rot(0), { offset: 0 })];
    for (let j = 0; j < k; j++) {
      const t0 = j * beat;
      frames.push(Object.assign(rot(hand.dir * -24), { offset: (t0 + beat * 0.42) / length, easing: "cubic-bezier(.6,0,.9,.5)" }));    // drawn back
      frames.push(Object.assign(rot(hand.dir * 30), { offset: (t0 + beat * 0.62) / length, easing: "cubic-bezier(.2,.6,.3,1)" }));     // the whip
      frames.push(Object.assign(rot(hand.dir * 6), { offset: (t0 + beat) / length, easing: "ease-in-out" }));
      setTimeout(() => hand.pose.classList.add("hold"), start + t0);
      setTimeout(() => {
        const from = octoSpot(hand.tile);
        hand.pose.classList.remove("hold");
        if (P.flow) octoPush(box, hand.whip[1], hand.dir * 2.6, 0, 0.06);    // the arm follows through after the file has left it
        release(j * 2 + h, from);
      }, start + t0 + beat * at);
    }
    frames.push(Object.assign(rot(hand.dir * -3), { offset: (k * beat + 150) / length, easing: "ease-in-out" }));
    frames.push(Object.assign(rot(0), { offset: 1 }));
    frames[0].easing = "cubic-bezier(.3,0,.4,1)";
    hand.act.animate(frames, { duration: length, delay: start });
    total = Math.max(total, start + length);
  });
  octoCalm(hands.slice(0, Math.min(2, n)), total);
  const lean = [{ transform: "none" }];
  for (let i = 0; i < n; i++) {
    lean.push({ transform: "translateY(1.6px) scale(1.015,.975)", offset: (i * (beat / 2) + beat * 0.4) / total });
    lean.push({ transform: "translateY(-2.2px) scale(.99,1.02)", offset: (i * (beat / 2) + beat * 0.64) / total });
  }
  lean.push({ transform: "none" });
  P.bodyAct.animate(lean, { duration: total, easing: "ease-in-out" });
  return total;
}

/* Reach up for files on their way in. caught(h) puts one in hand h for a moment. */
function octoReach(box, ms) {
  const hands = octoHands(box);
  octoCalm(hands, ms);
  for (const hand of hands) {
    hand.act.animate([Object.assign(rot(0), { easing: "cubic-bezier(.3,0,.3,1)" }), Object.assign(rot(hand.dir * 22), { offset: Math.min(0.4, 260 / ms) }),
      Object.assign(rot(hand.dir * 22), { offset: 1 - Math.min(0.35, 320 / ms), easing: "cubic-bezier(.4,0,.3,1)" }), rot(0)], { duration: ms });
  }
  return {
    spot: (h) => octoSpot(hands[h % 2].tile),
    caught: (h) => {
      const hand = hands[h % 2], p = hand.pose;
      p.classList.add("hold"); setTimeout(() => p.classList.remove("hold"), 430);
      if (box.octo.flow) octoPush(box, hand.whip[2], -hand.dir * 2.2, 0, 0.05);   // the hand gives under what lands in it
    },
  };
}

/* Eat: the mouth opens, each file that arrives is a bite, then a swallow and a glad moment. */
function octoEat(box) {
  const P = box.octo, m = P.mouth;
  box.classList.add("eating");
  const open = m.animate([{ transform: "scale(0)" }, { transform: "scale(1.08)", offset: 0.7 }, { transform: "scale(1)" }], { duration: 200, fill: "forwards", easing: "ease-out" });
  const hands = octoHands(box);
  octoCalm(hands, 60000);
  const hold = hands.map((hand) => hand.act.animate([rot(0), rot(hand.dir * 13)], { duration: 240, fill: "forwards", easing: "cubic-bezier(.3,0,.3,1)" }));
  return {
    spot: () => octoSpot(m),
    bite: () => {
      m.animate([{ transform: "scale(1)" }, { transform: "scale(1.12,.28)", offset: 0.45 }, { transform: "scale(1)" }], { duration: 190, easing: "ease-in-out" });
      if (P.flow) octoPush(box, P.flow.squash, 0.45, 0, 0.05); else P.bodyAct.animate([{ transform: "none" }, { transform: "translateY(1.4px) scale(1.02,.975)", offset: 0.45 }, { transform: "none" }], { duration: 190, easing: "ease-in-out" });
    },
    done: () => {
      const shut = m.animate([{ transform: "scale(1)" }, { transform: "scale(0)" }], { duration: 170, fill: "forwards", easing: "ease-in" });
      shut.finished.then(() => { open.cancel(); shut.cancel(); box.classList.remove("eating"); }).catch(() => null);
      hands.forEach((hand, i) => {
        const back = hand.act.animate([rot(hand.dir * 13), rot(0)], { duration: 380, fill: "forwards", easing: "cubic-bezier(.3,0,.3,1)" });
        back.finished.then(() => { hold[i].cancel(); back.cancel(); }).catch(() => null);
      });
      octoCalm(hands, 380);
      if (P.flow) octoPush(box, P.flow.squash, 0.7, 0, 0.08);    // the swallow
      setTimeout(() => octoCheer(box), 560);
    },
  };
}
