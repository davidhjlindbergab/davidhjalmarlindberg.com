/* Blick Scope: a scope for pictures and film. Version 2.0.0. (It was called Colobri Plume until Blick 3.2.)

   One instrument in place of the waveform, the vectorscope, the histogram and the gamut plot, measured in a color
   space that is even to the eye (OKLab) and drawn in the picture's own colors.

   New in 2.0
     What changed.  With a reference set (the frame before its look, the set a clip is matched to), the crown shows
                    what was done to the picture as three arrows: where the color of its shade, of its middle and of
                    its light went, from the reference to here. A look is read at a glance: shade to teal, light to
                    amber. (Option `arrows`.)
     Close up.      set("reach", 0.06) draws the middle of the crown and the plume three times as large: the casts of
                    neutrals are small, and this is where a white balance is judged. The scale rings say where one is.
     The ends.      The line of numbers says how much of the picture is clipped at white and crushed at black, as
                    soon as any of it is.
     BlickScope.read(analysis, reference)   the numbers and the sentence for a picture that is not on a scope (the
                    Numbers pane in scopes.js is written from it).

     The crown   what the picture's colors are: hue round the wheel, chroma outward. Warm light lies to the right,
                 cool to the left, magenta up and green down: the two axes are the two things white balance does.
     The plume   where those colors sit in the light: lightness upward in stops from mid grey, warm and cool sideways
                 on the same ruler as the crown. Its shaft, the spine, is the color of the picture's neutrals at every
                 tone. A straight spine up the middle is a balanced picture; a spine that leans from the black point
                 is a white balance; a spine that bends is a look. Where a cast is large enough to see, the spine
                 wears its color.
     The frame   the same lightness scale across the width of the picture (a waveform in the picture's own colors).
     The time    the tones of a clip through time, in their own colors, with the middle tone drawn through them.

   Use
     const scope = BlickScope.create(element, options)     draws into the element, at the element's size
     scope.update(picture, { time })      measure a picture: an image, a video, a canvas, ImageData,
                                          { data, width, height } (bytes or floats), or { samples } (x, r, g, b)
     scope.setReference(picture)          a picture to hold the others against (its shape and spine stay on)
     scope.setClips([{ id, label, picture }], selectedId)   several clips, each as its own plume
     scope.probe([r, g, b], x)            mark where a color of the picture lies
     scope.on("pick", fn)                 what the pointer is on;  scope.cover(pick) is where that is in the picture
     scope.on("push", fn)                 the scope dragged: how far to push the picture's color
     scope.on("select", fn)               a clip's plume clicked
     scope.on("point", fn)                which part the pointer is on, by name (for a guide);  scope.light(part) shows a part
     scope.reading()                      the numbers and a sentence;  scope.set(name, value);  scope.destroy()
     BlickScope.analyze(picture)          the measuring alone, without drawing

   The scope's units: lightness in stops from mid grey (18%); casts and chroma in OKLab times 100, where about 2 is
   the smallest difference an eye sees side by side. Colors are taken as the screen shows them (sRGB, the same
   primaries as Rec.709). Everything is worked out on the processor, in this file, with a 2D canvas: no WebGL, no
   libraries, nothing sent anywhere.

   The page's own styles can set its lines and words: --scope-line, --scope-line-faint, --scope-line-strong,
   --scope-text, --scope-text-dim, --scope-bright and --scope-ground on the element or above it.

   (c) David HJ Lindberg AB. */
(function (G) {
  "use strict";
  const VERSION = "2.0.0";
  const TAU = Math.PI * 2, RAD = Math.PI / 180;
  const WARM = 70 * RAD, CW = Math.cos(WARM), SW = Math.sin(WARM);   // the hue warm light leans to (amber); cool is opposite
  const MID = Math.cbrt(0.18);                                       // the lightness of 18% grey
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const F32 = (n) => new Float32Array(n);

  // ------------------------------------------------------------------------------------------------ color
  const eotf = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const oetf = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
  const LIN8 = F32(256), LINF = F32(4097), ENC = new Uint8ClampedArray(2049);
  for (let i = 0; i < 256; i++) LIN8[i] = eotf(i / 255);
  for (let i = 0; i <= 4096; i++) LINF[i] = eotf(i / 4096);
  for (let i = 0; i <= 2048; i++) ENC[i] = Math.round(255 * oetf((i / 2048) * (i / 2048)));   // indexed by the square root of the light
  const enc = (lin) => ENC[lin <= 0 ? 0 : lin >= 1 ? 2048 : (Math.sqrt(lin) * 2048 + 0.5) | 0];

  /* a cube root for light between 0 and 1: a table on a square-root axis, straight lines between its entries (within 0.00002) */
  const CBRT = F32(4098); for (let i = 0; i <= 4097; i++) CBRT[i] = Math.cbrt((i / 4096) * (i / 4096));
  const cbrt = (v) => { if (v <= 0) return 0; if (v >= 1) return Math.cbrt(v); const f = Math.sqrt(v) * 4096, i = f | 0; return CBRT[i] + (CBRT[i + 1] - CBRT[i]) * (f - i); };
  /* linear light -> OKLab (Björn Ottosson, 2020) */
  function toLab(r, g, b, o) {
    const l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    o[0] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    o[1] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    o[2] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return o;
  }
  function toLin(L, a, b, o) {
    let l = L + 0.3963377774 * a + 0.2158037573 * b, m = L - 0.1055613458 * a - 0.0638541728 * b, s = L - 0.0894841775 * a - 1.291485548 * b;
    l = l * l * l; m = m * m * m; s = s * s * s;
    o[0] = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    o[1] = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    o[2] = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
    return o;
  }
  const T3 = [0, 0, 0];
  /* A color of the screen for a lightness and a chroma vector; chroma is drawn in until the screen can show it. */
  function paint(L, a, b, o) {
    let k = 1;
    for (let i = 0; i < 12; i++) {
      toLin(L, a * k, b * k, T3);
      if (T3[0] >= -0.0005 && T3[1] >= -0.0005 && T3[2] >= -0.0005 && T3[0] <= 1.0005 && T3[1] <= 1.0005 && T3[2] <= 1.0005) break;
      k *= 0.88;
    }
    o[0] = enc(T3[0]); o[1] = enc(T3[1]); o[2] = enc(T3[2]);
    return o;
  }
  /* the same, from a table that fills itself as colors are asked for (the fields ask for the same few thousand, every frame) */
  const PL = 20, PA = 112, PR = 0.36, PT = new Uint8Array(PL * PA * PA * 3), PD = new Uint8Array(PL * PA * PA);
  function paintFast(L, a, b, o) {
    const li = L <= 0.5 ? 0 : L >= 0.975 ? PL - 1 : ((L - 0.5) * 40 + 0.5) | 0, ai = ((a + PR) * (PA / (2 * PR))) | 0, bi = ((b + PR) * (PA / (2 * PR))) | 0;
    if (ai < 0 || bi < 0 || ai >= PA || bi >= PA) return paint(L, a, b, o);
    const k = (li * PA + bi) * PA + ai, q = k * 3;
    if (!PD[k]) { paint(0.5 + li / 40, (ai + 0.5) * (2 * PR / PA) - PR, (bi + 0.5) * (2 * PR / PA) - PR, o); PT[q] = o[0]; PT[q + 1] = o[1]; PT[q + 2] = o[2]; PD[k] = 1; return o; }
    o[0] = PT[q]; o[1] = PT[q + 1]; o[2] = PT[q + 2];
    return o;
  }
  const css = (c, al) => "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + (al == null ? 1 : al) + ")";
  /* Faint tints are made easier to see (a cast of 0.01 is drawn as 0.03); strong colors are left as they are. */
  const lift = (C) => 1 + 1.9 * Math.exp(-C / 0.035);
  const stopsOf = (L) => (L <= 0 ? -Infinity : 3 * Math.log2(L) - Math.log2(0.18));
  const lightOfStops = (s) => Math.cbrt(0.18 * Math.pow(2, s));
  const HUES = [[20, "pink"], [45, "red"], [75, "orange"], [102, "amber"], [125, "yellow"], [160, "green"], [200, "teal"], [235, "cyan"], [275, "blue"], [310, "violet"], [345, "magenta"], [361, "pink"]];
  const hueName = (h) => { h = ((h % 360) + 360) % 360; for (const e of HUES) if (h < e[0]) return e[1]; return "pink"; };

  /* What the screen can show (sRGB and Rec.709 share it): the widest chroma at every hue, and the widest reach to the
     warm and to the cool side at every lightness. Measured once, on the faces of the color cube. */
  let GAMUT = null;
  function gamut() {
    if (GAMUT) return GAMUT;
    const foot = F32(360), lo = F32(129).fill(0), hi = F32(129).fill(0), o = [0, 0, 0], n = 72;
    const see = (r, g, b) => {
      toLab(eotf(r), eotf(g), eotf(b), o);
      const C = Math.hypot(o[1], o[2]), h = Math.atan2(o[2], o[1]) / RAD, k = (Math.round(h) + 360) % 360;
      if (C > foot[k]) foot[k] = C;
      const w = o[1] * CW + o[2] * SW, j = Math.round(clamp(o[0], 0, 1) * 128);
      if (w < lo[j]) lo[j] = w; if (w > hi[j]) hi[j] = w;
    };
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { const u = i / n, v = j / n; see(0, u, v); see(1, u, v); see(u, 0, v); see(u, 1, v); see(u, v, 0); see(u, v, 1); }
    for (let pass = 0; pass < 2; pass++) for (let k = 0; k < 360; k++) foot[k] = Math.max(foot[k], 0.5 * (foot[(k + 359) % 360] + foot[(k + 1) % 360]) * 0.995);   // close the gaps between samples
    for (let j = 1; j < 128; j++) { lo[j] = Math.min(lo[j], 0.5 * (lo[j - 1] + lo[j + 1])); hi[j] = Math.max(hi[j], 0.5 * (hi[j - 1] + hi[j + 1])); }
    const marks = [["R", 1, 0, 0], ["Y", 1, 1, 0], ["G", 0, 1, 0], ["C", 0, 1, 1], ["B", 0, 0, 1], ["M", 1, 0, 1]].map((m) => { toLab(m[1], m[2], m[3], o); return { name: m[0], a: o[1], b: o[2] }; });
    return (GAMUT = { foot, lo, hi, marks });
  }

  // ------------------------------------------------------------------------------------------------ reading a picture
  const TB = 128, HB = 180, NB = 48, CB = 48, CR = 0.12;   // tone bins, hue bins, spine bands, and the grid the neutrals are looked for in
  /* which hue bin a chroma vector is in, from a table (an arctangent per sample is the slow way) */
  const HT = 200, HS = HT / 0.8, HUEBIN = new Uint8Array(HT * HT);
  for (let j = 0; j < HT; j++) for (let i = 0; i < HT; i++) { let h = Math.atan2((j + 0.5) / HS - 0.4, (i + 0.5) / HS - 0.4) / RAD; if (h < 0) h += 360; HUEBIN[j * HT + i] = Math.min(HB - 1, (h * HB / 360) | 0); }
  const hueBin = (a, b) => { const i = ((a + 0.4) * HS) | 0, j = ((b + 0.4) * HS) | 0; return HUEBIN[(j < 0 ? 0 : j >= HT ? HT - 1 : j) * HT + (i < 0 ? 0 : i >= HT ? HT - 1 : i)]; };
  let grab = null;
  const PLACES = {}, PLACEKEYS = [];                       // where the samples of a grid lie in the picture (the same for every frame of a clip)
  const GRID = [F32(NB * CB * CB), F32(NB * CB * CB), F32(NB * CB * CB)];   // the search for neutrals, used again for every picture
  /* Anything that holds a picture -> { data, w, h, step, float }. */
  function pixelsOf(src, budget) {
    if (!src) return null;
    if (src.samples) return src;
    if (src.data && (src.width || src.w)) return { data: src.data, w: src.width || src.w, h: src.height || src.h, stride: src.stride || 4, float: src.data instanceof Float32Array };
    const sw = src.videoWidth || src.naturalWidth || src.width, sh = src.videoHeight || src.naturalHeight || src.height;
    if (!sw || !sh) return null;
    const k = Math.min(1, Math.sqrt(budget / (sw * sh))), w = Math.max(8, Math.round(sw * k)), h = Math.max(8, Math.round(sh * k));
    if (!grab) { grab = document.createElement("canvas"); grab.x = grab.getContext("2d", { willReadFrequently: true }); }
    if (grab.width !== w || grab.height !== h) { grab.width = w; grab.height = h; }
    grab.x.imageSmoothingQuality = "medium";
    grab.x.drawImage(src, 0, 0, w, h);
    return { data: grab.x.getImageData(0, 0, w, h).data, w, h, stride: 4, float: false };
  }

  /* Measure a picture. Returns the samples in OKLab with everything the scope draws from, and the numbers it reports. */
  function analyze(src, opt) {
    opt = opt || {};
    const budget = opt.samples || 90000, p = pixelsOf(src, budget);
    if (!p) return null;
    let n, L, a, b, x, y, grid0 = null;
    const o = [0, 0, 0];
    let clipHi = 0, clipLo = 0;
    if (p.samples) {   // loose samples: [x, r, g, b] by default (display values, 0 to 1)
      const s = p.samples, st = p.stride || 4, at = p.at == null ? 1 : p.at, xa = p.x == null ? 0 : p.x;
      n = Math.floor(s.length / st); L = F32(n); a = F32(n); b = F32(n); x = F32(n); y = null;
      for (let i = 0, q = 0; i < n; i++, q += st) {
        const r = clamp(s[q + at], 0, 1), g = clamp(s[q + at + 1], 0, 1), bl = clamp(s[q + at + 2], 0, 1);
        toLab(LINF[(r * 4096 + 0.5) | 0], LINF[(g * 4096 + 0.5) | 0], LINF[(bl * 4096 + 0.5) | 0], o);
        L[i] = o[0]; a[i] = o[1]; b[i] = o[2]; x[i] = xa < 0 ? (i + 0.5) / n : s[q + xa];
        if (r >= 0.996 || g >= 0.996 || bl >= 0.996) clipHi++; if (r <= 0.004 && g <= 0.004 && bl <= 0.004) clipLo++;
      }
    } else {
      // (opt.area: the part of the picture to measure, [left, top, right, bottom] as fractions, to leave black bars out)
      const ar = opt.area || [0, 0, 1, 1], ax = clamp(ar[0], 0, 0.99), ay = clamp(ar[1], 0, 0.99), aw = clamp(ar[2], ax + 0.01, 1) - ax, ah = clamp(ar[3], ay + 0.01, 1) - ay;
      const d = p.data, st = p.stride, step = Math.max(1, Math.sqrt((p.w * aw * p.h * ah) / budget)), cols = Math.max(1, Math.round(p.w * aw / step)), rows = Math.max(1, Math.round(p.h * ah / step));
      n = cols * rows; L = F32(n); a = F32(n); b = F32(n); grid0 = [cols, rows];
      const key = cols + "x" + rows; let pos = PLACES[key];
      if (!pos) { pos = PLACES[key] = { x: F32(n), y: F32(n) }; for (let ry = 0, i = 0; ry < rows; ry++) for (let rx = 0; rx < cols; rx++, i++) { pos.x[i] = (rx + 0.5) / cols; pos.y[i] = (ry + 0.5) / rows; } PLACEKEYS.push(key); if (PLACEKEYS.length > 24) delete PLACES[PLACEKEYS.shift()]; }
      x = pos.x; y = pos.y;
      let i = 0;
      for (let ry = 0; ry < rows; ry++) {
        const py = Math.min(p.h - 1, ((ay + (ry + 0.5) / rows * ah) * p.h) | 0);
        for (let rx = 0; rx < cols; rx++, i++) {
          const px = Math.min(p.w - 1, ((ax + (rx + 0.5) / cols * aw) * p.w) | 0), q = (py * p.w + px) * st;
          let r, g, bl;
          if (p.float) { r = clamp(d[q], 0, 1); g = clamp(d[q + 1], 0, 1); bl = clamp(d[q + 2], 0, 1); toLab(LINF[(r * 4096 + 0.5) | 0], LINF[(g * 4096 + 0.5) | 0], LINF[(bl * 4096 + 0.5) | 0], o); if (r >= 0.996 || g >= 0.996 || bl >= 0.996) clipHi++; if (r <= 0.004 && g <= 0.004 && bl <= 0.004) clipLo++; }
          else { r = d[q]; g = d[q + 1]; bl = d[q + 2]; toLab(LIN8[r], LIN8[g], LIN8[bl], o); if (r >= 254 || g >= 254 || bl >= 254) clipHi++; if (r <= 1 && g <= 1 && bl <= 1) clipLo++; }
          L[i] = o[0]; a[i] = o[1]; b[i] = o[2];
        }
      }
    }
    const A = { n, L, a, b, x, y, cols: grid0 ? grid0[0] : Math.round(Math.sqrt(n) * 1.3), rows: grid0 ? grid0[1] : 0, aspect: p.w && p.h ? p.w / p.h : 0, clipHi: n ? clipHi / n : 0, clipLo: n ? clipLo / n : 0 };
    if (!n) return A;

    // tone, hue, chroma, and the grid the neutrals are found in
    const tn = F32(TB), ta = F32(TB), tb = F32(TB), hw = F32(HB), grid = GRID[0], gra = GRID[1], grb = GRID[2], g2 = CB / (2 * CR);
    grid.fill(0); gra.fill(0); grb.fill(0);
    let sumC = 0, sumL = 0;
    for (let i = 0; i < n; i++) {
      const l = L[i], ai = a[i], bi = b[i], C = Math.sqrt(ai * ai + bi * bi);
      const k = l >= 1 ? TB - 1 : (l * TB) | 0; tn[k]++; ta[k] += ai; tb[k] += bi;
      sumC += C; sumL += l;
      if (C > 0.02) hw[hueBin(ai, bi)] += C - 0.02;
      const band = l >= 1 ? NB - 1 : (l * NB) | 0;
      const ga = ((ai + CR) * g2) | 0, gb = ((bi + CR) * g2) | 0;
      if (ai > -CR && bi > -CR && ga < CB && gb < CB) { const q = (band * CB + gb) * CB + ga; grid[q]++; gra[q] += ai; grb[q] += bi; }
    }
    A.tone = { n: tn, a: ta, b: tb }; A.hue = hw; A.chroma = sumC / n; A.saturation = sumL > 0 ? sumC / sumL : 0;

    // percentiles of lightness
    const pct = (q) => { let acc = 0; const want = q * n; for (let k = 0; k < TB; k++) { if (acc + tn[k] >= want) return (k + (tn[k] ? (want - acc) / tn[k] : 0.5)) / TB; acc += tn[k]; } return 1; };
    A.black = pct(0.01); A.white = pct(0.99); A.median = pct(0.5); A.low = pct(0.25); A.high = pct(0.75);

    // the spine: where the neutrals of each tone lie. A climb to the densest place near grey, first for the whole
    // picture, then tone by tone from there.
    // (a window of radius `rad` is moved to the middle of what it holds, a few times; what lies far from `home` counts
    //  for less, so a large colored thing beside the neutrals does not pull the window onto itself)
    const climb = (band0, band1, ca, cb, rad, turns, ha, hb, far) => {
      let mass = 0; const r2 = 1 / (rad * rad), f2 = 1 / (2 * far * far);
      for (let t = 0; t < turns; t++) {
        let sw = 0, sa = 0, sb = 0;
        for (let band = band0; band < band1; band++) for (let gb = 0, q = band * CB * CB; gb < CB; gb++) {
          const rowb = (gb + 0.5) / g2 - CR - cb; if (rowb > rad + 0.003 || rowb < -rad - 0.003) { q += CB; continue; }
          for (let ga = 0; ga < CB; ga++, q++) { const c = grid[q]; if (!c) continue; const pa = gra[q] / c, pb = grb[q] / c, va = pa - ca, vb = pb - cb, d = 1 - (va * va + vb * vb) * r2; if (d <= 0) continue; const w = c * d * d * Math.exp(-((pa - ha) * (pa - ha) + (pb - hb) * (pb - hb)) * f2); sw += w; sa += w * va; sb += w * vb; }
        }
        mass = sw; if (!sw) break;
        ca += sa / sw; cb += sb / sw;
      }
      return [ca, cb, mass];
    };
    const all = climb(0, NB, 0, 0, 0.055, 5, 0, 0, 0.045);
    const sa = F32(NB), sb = F32(NB), sc = F32(NB);
    for (let band = 0; band < NB; band++) { const c = climb(band, band + 1, all[0], all[1], 0.036, 3, all[0], all[1], 0.035); sa[band] = c[0]; sb[band] = c[1]; sc[band] = c[2] / n; }
    // smooth along the tones, by how sure each tone is
    const fa = F32(NB), fb = F32(NB), fc = F32(NB);
    for (let band = 0; band < NB; band++) {
      let w = 0, x1 = 0, y1 = 0;
      for (let d = -3; d <= 3; d++) { const j = band + d; if (j < 0 || j >= NB) continue; const k = sc[j] * (4 - Math.abs(d)); w += k; x1 += k * sa[j]; y1 += k * sb[j]; }
      fa[band] = w ? x1 / w : all[0]; fb[band] = w ? y1 / w : all[1]; fc[band] = clamp((w / 10) / 0.0008, 0, 1);
    }
    A.spine = { a: fa, b: fb, sure: fc, all: [all[0], all[1]] };
    A.at = (l) => { const f = clamp(l * NB - 0.5, 0, NB - 1), j = f | 0, t = f - j, j2 = Math.min(NB - 1, j + 1); return [fa[j] + (fa[j2] - fa[j]) * t, fb[j] + (fb[j2] - fb[j]) * t, fc[j] + (fc[j2] - fc[j]) * t]; };
    const part = (l0, l1) => { let w = 0, x1 = 0, y1 = 0; for (let band = 0; band < NB; band++) { const l = (band + 0.5) / NB; if (l < l0 || l >= l1) continue; const k = sc[band]; w += k; x1 += k * sa[band]; y1 += k * sb[band]; } return w > 0.002 ? { a: x1 / w, b: y1 / w, share: w } : { a: all[0], b: all[1], share: 0 }; };
    A.balance = { low: part(0.08, 0.38), mid: part(0.38, 0.72), high: part(0.72, 0.97), all: { a: all[0], b: all[1], share: all[2] / n } };

    // the colors themselves: the peaks round the hue circle
    const sm = F32(HB); let total = 0;
    for (let k = 0; k < HB; k++) { let v = 0; for (let d = -4; d <= 4; d++) v += hw[(k + d + HB) % HB] * (5 - Math.abs(d)); sm[k] = v / 25; total += hw[k]; }
    const peaks = [];
    if (total > 0) for (let k = 0; k < HB; k++) { const v = sm[k]; if (v > sm[(k + 1) % HB] && v >= sm[(k + HB - 1) % HB] && v > total * 0.004) peaks.push(k); }
    // a color belongs to the nearest peak; shallow peaks that sit on a neighbour's shoulder are folded into it
    const keep = peaks.filter((k) => { for (const j of peaks) { if (j === k || sm[j] <= sm[k]) continue; let d = Math.abs(j - k); d = Math.min(d, HB - d); if (d < 12) { let lowest = sm[k]; const dir = ((j - k + HB) % HB) < HB / 2 ? 1 : -1; for (let q = k; q !== j; q = (q + dir + HB) % HB) lowest = Math.min(lowest, sm[q]); if (lowest > sm[k] * 0.72) return false; } } return true; });
    const owner = new Int16Array(HB).fill(-1);
    if (keep.length) for (let k = 0; k < HB; k++) { let best = 0, bd = 1e9; for (let e = 0; e < keep.length; e++) { let d = Math.abs(keep[e] - k); d = Math.min(d, HB - d); if (d < bd) { bd = d; best = e; } } owner[k] = best; }
    const els = keep.map(() => ({ n: 0, L: 0, a: 0, b: 0 }));
    const who = new Int8Array(n).fill(-1);
    let grey = 0;
    for (let i = 0; i < n; i++) {
      const ai = a[i], bi = b[i], C2 = ai * ai + bi * bi;
      if (C2 < 0.0009) { grey++; continue; }
      if (!keep.length) continue;
      const e = owner[hueBin(ai, bi)], el = els[e];
      el.n++; el.L += L[i]; el.a += ai; el.b += bi; who[i] = e;
    }
    A.who = who; A.grey = grey / n;
    A.colors = els.map((e, i) => (e.n ? { id: i, share: e.n / n, L: e.L / e.n, a: e.a / e.n, b: e.b / e.n } : null)).filter((e) => e && e.share >= 0.012).map((e) => { e.C = Math.hypot(e.a, e.b); e.h = (Math.atan2(e.b, e.a) / RAD + 360) % 360; e.name = hueName(e.h); return e; }).sort((p1, p2) => p2.share - p1.share).slice(0, 7);

    // skin: tones whose color, seen against the picture's own neutral at that lightness, lies where skin lies
    // (where skin is can be told: opt.skin is one byte per sample, or a picture of it, { data, width, height }, white where
    //  skin is. Told, every such sample counts; untold, the tones that lie where skin lies are taken for it.)
    let kn = 0, kL = 0, ka = 0, kb = 0, kda = 0, kdb = 0;
    const s1 = Math.sin(SKIN[0] * RAD), c1 = Math.cos(SKIN[0] * RAD), s2 = Math.sin(SKIN[1] * RAD), c2 = Math.cos(SKIN[1] * RAD);
    let mask = opt.skin || null;
    if (mask && mask.data && y) { const md = mask.data, mw = mask.width, mh = mask.height, ch = Math.max(1, Math.round(md.length / (mw * mh))), cut = md instanceof Float32Array ? 0.5 : 127, m2 = new Uint8Array(n); for (let i = 0; i < n; i++) m2[i] = md[(Math.min(mh - 1, (y[i] * mh) | 0) * mw + Math.min(mw - 1, (x[i] * mw) | 0)) * ch] > cut ? 1 : 0; mask = m2; }
    else if (mask && mask.length !== n) mask = null;
    for (let i = 0; i < n; i++) {
      const l = L[i];
      if (mask) { if (!mask[i]) continue; }
      else if (l < 0.22 || l > 0.95) continue;
      const band = l >= 1 ? NB - 1 : (l * NB) | 0, da = a[i] - fa[band], db = b[i] - fb[band];
      if (!mask) { const C2 = da * da + db * db; if (C2 < SKIN[2] * SKIN[2] || C2 > SKIN[3] * SKIN[3] || c1 * db - s1 * da < 0 || c2 * db - s2 * da > 0) continue; }
      kn++; kL += l; ka += a[i]; kb += b[i]; kda += da; kdb += db;
    }
    A.skin = kn > n * 0.004 ? { share: kn / n, L: kL / kn, a: ka / kn, b: kb / kn, da: kda / kn, db: kdb / kn, hue: (Math.atan2(kdb, kda) / RAD + 360) % 360, C: Math.hypot(kda, kdb) / kn, sure: !!mask } : null;
    return A;
  }
  const SKIN = [30, 66, 0.025, 0.125, 47];   // skin, against the neutral of its own light: hue from, hue to, chroma from, chroma to, the middle hue

  /* The numbers, in the units a person grades in. Casts and chroma are OKLab times 100: about 2 is the smallest
     difference an eye sees side by side. */
  function reading(A, R) {
    if (!A || !A.n) return null;
    const wt = (p) => ({ warm: 100 * (p.a * CW + p.b * SW), magenta: 100 * (p.a * SW - p.b * CW), share: p.share });
    const r = {
      exposure: stopsOf(Math.max(A.median, FLOOR)), black: stopsOf(Math.max(A.black, FLOOR)), white: stopsOf(Math.max(A.white, FLOOR)), range: stopsOf(Math.max(A.white, FLOOR)) - stopsOf(Math.max(A.black, FLOOR)),
      chroma: 100 * A.chroma, saturation: 100 * A.saturation, grey: A.grey, clipped: A.clipHi, crushed: A.clipLo,
      balance: { shadows: wt(A.balance.low), mids: wt(A.balance.mid), highlights: wt(A.balance.high), all: wt(A.balance.all) },
      colors: A.colors.map((c) => ({ name: c.name, share: c.share, lightness: c.L, chroma: 100 * c.C, hue: c.h })),
      skin: A.skin ? { share: A.skin.share, hue: A.skin.hue, chroma: 100 * A.skin.C, stops: stopsOf(A.skin.L), off: A.skin.hue < SKIN[0] ? A.skin.hue - SKIN[0] : A.skin.hue > SKIN[1] ? A.skin.hue - SKIN[1] : 0, known: A.skin.sure } : null,
    };
    if (R && R.n) {
      const q = reading(R);
      r.against = { exposure: r.exposure - q.exposure, range: r.range - q.range, chroma: q.saturation > 0.05 ? r.saturation / q.saturation - 1 : 0, warm: r.balance.all.warm - q.balance.all.warm, magenta: r.balance.all.magenta - q.balance.all.magenta,
        shadows: { warm: r.balance.shadows.warm - q.balance.shadows.warm, magenta: r.balance.shadows.magenta - q.balance.shadows.magenta }, highlights: { warm: r.balance.highlights.warm - q.balance.highlights.warm, magenta: r.balance.highlights.magenta - q.balance.highlights.magenta } };
    }
    r.text = sentence(r);
    return r;
  }
  const FLOOR = Math.cbrt(0.18 / 256);   // 8 stops under mid grey: below it a screen shows black
  const f1 = (v) => (Math.abs(v) < 0.05 ? "0" : (v > 0 ? "+" : "−") + Math.abs(v).toFixed(1));
  function sentence(r) {
    const s = [];
    s.push("Middle tone " + f1(r.exposure) + " stops from mid grey, " + r.range.toFixed(1) + " stops from black to white.");
    const b = r.balance.all, cast = Math.hypot(b.warm, b.magenta);
    s.push(b.share < 0.01 ? "No neutrals to judge the balance by." : cast < 1 ? "Neutrals are neutral." : "Neutrals lean " + cast.toFixed(1) + " toward " + (Math.abs(b.warm) >= Math.abs(b.magenta) ? (b.warm > 0 ? "warm" : "cool") : b.magenta > 0 ? "magenta" : "green") + ".");
    if (r.colors.length) { const by = []; for (const c of r.colors) { const e = by.find((x) => x.name === c.name); if (e) e.share += c.share; else by.push({ name: c.name, share: c.share }); } by.sort((p, q) => q.share - p.share); s.push("Colors: " + by.slice(0, 4).map((c) => c.name + " " + Math.round(c.share * 100) + "%").join(", ") + "."); }
    if (r.skin && r.skin.known) s.push(r.skin.chroma < 100 * SKIN[2] ? "Skin is nearly grey." : r.skin.off < -1 ? "Skin leans " + Math.round(-r.skin.off) + "° toward red." : r.skin.off > 1 ? "Skin leans " + Math.round(r.skin.off) + "° toward yellow." : r.skin.chroma > 100 * SKIN[3] ? "Skin is very saturated." : "Skin sits where skin lies.");
    if (r.clipped > 0.005) s.push(Math.round(r.clipped * 100) + "% clipped at white.");
    if (r.against) { const g = r.against, p = []; if (Math.abs(g.exposure) >= 0.1) p.push(Math.abs(g.exposure).toFixed(1) + " stops " + (g.exposure > 0 ? "brighter" : "darker")); if (Math.abs(g.chroma) >= 0.05) p.push(Math.round(Math.abs(g.chroma) * 100) + "% " + (g.chroma > 0 ? "more" : "less") + " color"); if (Math.abs(g.warm) >= 0.7) p.push(Math.abs(g.warm).toFixed(1) + (g.warm > 0 ? " warmer" : " cooler")); if (Math.abs(g.magenta) >= 0.7) p.push(Math.abs(g.magenta).toFixed(1) + (g.magenta > 0 ? " more magenta" : " greener")); s.push(p.length ? "Against the reference: " + p.join(", ") + "." : "It matches the reference."); }
    return s.join(" ");
  }

  // ------------------------------------------------------------------------------------------------ drawing
  /* A field of counted marks: how many samples fell in each cell, and the sum of their chroma vectors. */
  function Field() { return { w: 0, h: 0, n: null, a: null, b: null, t: null, img: null, cv: null, cx: null }; }
  function fit(f, w, h) {
    if (f.w === w && f.h === h) { f.n.fill(0); f.a.fill(0); f.b.fill(0); return f; }
    f.w = w; f.h = h; f.n = F32(w * h); f.a = F32(w * h); f.b = F32(w * h); f.t = F32(w * h);
    if (!f.cv) { f.cv = document.createElement("canvas"); f.cx = f.cv.getContext("2d"); }
    f.cv.width = w; f.cv.height = h; f.img = f.cx.createImageData(w, h); f.lut = null;
    return f;
  }
  /* soften by one cell each way (1 2 1), so single samples read as marks and not as noise */
  function soften(f, withColor) {
    const w = f.w, h = f.h, t = f.t;
    const pass = (s) => {
      for (let y = 0, q = 0; y < h; y++) { let p = s[q], c = p; for (let x = 0; x < w; x++, q++) { const nx = x + 1 < w ? s[q + 1] : c; t[q] = p + 2 * c + nx; p = c; c = nx; } }
      for (let x = 0; x < w; x++) { let p = t[x], c = p; for (let y = 0, q = x; y < h; y++, q += w) { const nx = y + 1 < h ? t[q + w] : c; s[q] = (p + 2 * c + nx) * 0.0625; p = c; c = nx; } }
    };
    pass(f.n); if (withColor) { pass(f.a); pass(f.b); }
  }
  /* counts -> light. `per` is what an even spread would put in one cell; gain and gamma set how fast marks fill in. */
  function expose(f, per, gain, colorAt, lightAt) {
    const d = f.img.data, n = f.n, w = f.w, h = f.h, c = [0, 0, 0], k = gain / per;
    for (let y = 0, q = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, q++, o += 4) {
      const v = n[q];
      if (v < 1e-4) { d[o + 3] = 0; continue; }
      const t = 1 - Math.exp(-Math.pow(v * k, 0.72));
      if (colorAt) colorAt(x, y, c);
      else { const ma = f.a[q] / v, mb = f.b[q] / v, C = Math.sqrt(ma * ma + mb * mb), s = lift(C); paintFast(lightAt(y), ma * s, mb * s, c); }
      d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = (t * 255 + 0.5) | 0;
    }
    f.cx.putImageData(f.img, 0, 0);
  }

  const SETZ = 0.5;   // clips side by side are drawn on a ruler twice as wide as the plume's
  const DEFAULTS = {
    views: ["crown", "plume", "frame"],  // what is shown, of "crown", "plume", "frame" and "time"
    layout: "auto",                      // "auto", "row" (side by side) or "stack" (the crown over the plume, on one ruler)
    warm: "right",                       // warm light to the right (as on a temperature slider) or to the "left" (as on a vectorscope)
    reach: 0.2,                          // the chroma at the crown's edge. The screen's own colors end between 0.15 (cyan) and 0.32 (magenta)
    samples: 64000,                      // how many samples a picture is measured with
    glow: 0.5, gain: 1,                  // the light round the marks, and how fast they fill in
    spine: true, skin: true, gamut: true, ring: true, tones: true, readout: true,
    colors: false,                       // a dot for each of the picture's main colors, as large as its share
    arrows: true,                        // with a reference: where the color of the shade, the middle and the light went
    labels: true,                        // the words and numbers on the scales (off for a very small scope)
    hold: 0,                             // 0 to 1: how much of the pictures before stays on the scope (in film, flicker then shows as a shimmer)
  };

  function create(el, options) {
    const O = Object.assign({}, DEFAULTS, options || {}), D = document;
    const cv = D.createElement("canvas"), g = cv.getContext("2d");
    cv.style.cssText = "display:block;width:100%;height:100%;touch-action:pan-y";
    cv.setAttribute("role", "img"); cv.setAttribute("aria-label", "Scope");
    el.appendChild(cv);
    const F = { crown: Field(), plume: Field(), frame: Field(), small: D.createElement("canvas") };
    let A = null, R = null, RC = null, W = 0, H = 0, dpr = 1, boxes = {}, ink = {}, font = "", raf = 0, probe = null, hover = null, gone = false, held = {};
    let clips = null, chosen = null, union = null, lit = null, onPart = null;         // several clips side by side; a part shown lit; the part under the pointer
    const TC = 360, TR = 64, past = { n: F32(TC * TR), a: F32(TC * TR), b: F32(TC * TR), mid: F32(TC).fill(-1), lo: F32(TC), hi: F32(TC), has: new Uint8Array(TC), now: -1, any: false, cv: null, img: null };   // the film so far
    const listeners = {};
    const sign = () => (O.warm === "left" ? -1 : 1);
    const together = () => {                                                         // every clip as one picture (worked out when first asked for)
      if (union || !clips) return union;
      const tot = clips.reduce((s, c) => s + (c.A ? c.A.n : 0), 0), each = Math.max(1, Math.ceil(tot / 60000)), m = clips.reduce((s, c) => s + (c.A ? Math.ceil(c.A.n / each) : 0), 0), buf = F32(m * 4); let q = 0;
      for (const c of clips) if (c.A) for (let i = 0; i < c.A.n; i += each, q += 4) { toLin(c.A.L[i], c.A.a[i], c.A.b[i], T3); buf[q] = c.A.x[i]; buf[q + 1] = oetf(clamp(T3[0], 0, 1)); buf[q + 2] = oetf(clamp(T3[1], 0, 1)); buf[q + 3] = oetf(clamp(T3[2], 0, 1)); }
      return (union = analyze({ samples: buf.subarray(0, q) }));
    };
    const shown = () => (clips ? (chosen && chosen.A) || together() : A);            // what the crown and the numbers speak of

    function style() {
      const cs = getComputedStyle(el), v = (n, d) => (cs.getPropertyValue(n) || "").trim() || d;
      ink = { line: v("--scope-line", "rgba(255,255,255,0.10)"), faint: v("--scope-line-faint", "rgba(255,255,255,0.055)"), strong: v("--scope-line-strong", "rgba(255,255,255,0.22)"), text: v("--scope-text", "rgba(255,255,255,0.58)"), dim: v("--scope-text-dim", "rgba(255,255,255,0.36)"), bright: v("--scope-bright", "rgba(255,255,255,0.92)"), ground: v("--scope-ground", "") };
      font = cs.fontFamily || "system-ui, sans-serif";
    }
    function layout() {
      const r = el.getBoundingClientRect();
      dpr = Math.min(3, G.devicePixelRatio || 1); W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
      const has = (n) => O.views.indexOf(n) >= 0, pad = O.labels ? 10 : 4, foot = O.readout ? 22 : 0, ring = O.ring ? 15 : 3, gut = O.labels ? 22 : 0, tw = O.tones ? 22 : 0, under = O.labels ? 15 : 0;
      const stack = O.layout === "stack" || (O.layout === "auto" && H > W * 1.08), side = ["frame", "time"].filter(has);
      boxes = {};
      if (stack) {       // the crown over the plume: one ruler, one neutral axis
        const across = W - pad * 2 - gut - tw - 4, tall = H - foot - pad * 2;
        const rad = Math.max(4, Math.min(Math.max(24, across / 2), has("crown") ? Math.max(24, tall * (has("plume") || clips ? 0.31 : 0.5) - ring) : 1e9, Math.max(4, across / 2)));
        const cx = pad + gut + across / 2;
        let y = pad;
        if (has("crown")) { boxes.crown = { cx, cy: y + ring + rad, r: rad }; y += 2 * (ring + rad) + 12; }
        const left = H - foot - pad - y, each = has("plume") || clips ? Math.min(left * 0.24, 96) : (left - side.length * (under + 6)) / Math.max(1, side.length);
        const ph = left - under - side.length * (each + under + 6);
        if (clips) boxes.set = { x: pad + gut, y, w: W - pad * 2 - gut, h: left - under };
        else {
          if (has("plume") && ph > 40) { boxes.plume = { x: cx - rad, y, w: 2 * rad, h: ph, mid: cx, k: rad }; if (tw) boxes.tones = { x: cx + rad + 4, y, w: tw, h: ph }; y += ph + under + 6; }
          for (const name of side) if (each > 28) { boxes[name] = { x: cx - rad, y, w: 2 * rad + (tw ? 4 + tw : 0), h: each }; y += each + under + 6; }
        }
      } else {
        const tall = H - foot - pad * 2 - under, rest0 = W - pad * 2;
        let rad = Math.max(24, tall / 2 - ring + 7);
        if (has("crown") && (has("plume") || clips)) rad = Math.min(rad, (rest0 - 2 * ring - 12 - gut - 4 - tw) / 4);
        else if (has("crown")) rad = Math.min(rad, rest0 / 2 - ring);
        rad = Math.max(4, rad);
        let x = pad; const y = pad + 2, h = tall;
        if (has("crown")) { boxes.crown = { cx: x + ring + rad, cy: pad + (tall + under) / 2, r: rad }; x += 2 * (ring + rad) + 12; }
        if (clips) boxes.set = { x: x + gut, y, w: W - pad - x - gut, h };
        else {
          if (has("plume")) { const pw = has("crown") ? 2 * rad : side.length ? Math.min((W - pad - x - gut) * 0.45, h * 1.2) : W - pad - x - gut - tw - 4; boxes.plume = { x: x + gut, y, w: pw, h, mid: x + gut + pw / 2, k: has("crown") ? rad : pw / 2 }; x += gut + pw; if (tw) { boxes.tones = { x: x + 4, y, w: tw, h }; x += 4 + tw; } x += 18; }
          else x += gut;
          const room = W - pad - x - (side.length - 1) * 18;
          if (side.length && room / side.length > 56) for (const name of side) { boxes[name] = { x, y, w: room / side.length, h }; x += room / side.length + 18; }
        }
      }
    }

    // ---- measuring into fields
    const cellOf = (n) => clamp(Math.sqrt(n) * 0.0045, 0.3, dpr > 1.5 ? 1.2 : 1);
    function fillPlume(f, Aq, w, h, k) {   // lightness upward, warm and cool sideways
      const n = Aq.n, L = Aq.L, a = Aq.a, b = Aq.b, sg = sign(), fn = f.n, fa = f.a, fb = f.b, c0 = w / 2;
      for (let i = 0; i < n; i++) { const px = (c0 + sg * (a[i] * CW + b[i] * SW) * k) | 0, py = ((1 - L[i]) * (h - 1) + 0.5) | 0; if (px >= 0 && px < w && py >= 0 && py < h) { const q = py * w + px; fn[q]++; fa[q] += a[i]; fb[q] += b[i]; } }
    }
    function fill() {
      const Aq = shown(); if (!Aq || !Aq.n) return;
      const n = Aq.n, L = Aq.L, a = Aq.a, b = Aq.b, sg = sign(), cell = cellOf(n), keep = O.hold > 0 ? clamp(O.hold, 0, 0.97) : 0;
      const start = (name, w, h) => { const f = F[name]; if (keep && f.w === w && f.h === h && held[name]) { for (let i = 0; i < f.n.length; i++) { f.n[i] *= keep; f.a[i] *= keep; f.b[i] *= keep; } return f; } held[name] = true; return fit(f, w, h); };
      if (boxes.crown) {
        const B = boxes.crown, s = Math.max(48, Math.round(2 * B.r * cell)), f = start("crown", s, s), k = (s / 2) / O.reach, fn = f.n, c0 = s / 2;
        for (let i = 0; i < n; i++) { const w = a[i] * CW + b[i] * SW, t = a[i] * SW - b[i] * CW, px = (c0 + sg * w * k) | 0, py = (c0 - t * k) | 0; if (px >= 0 && py >= 0 && px < s && py < s) fn[py * s + px]++; }
      }
      if (boxes.plume) { const B = boxes.plume, w = Math.max(48, Math.round(B.w * cell)), h = Math.max(48, Math.round(B.h * cell)); fillPlume(start("plume", w, h), Aq, w, h, (B.k / B.w) * w / O.reach); }
      if (boxes.frame) {
        const B = boxes.frame, w = Math.max(48, Math.min(Math.round(B.w * cell), Aq.cols || 1e9)), h = Math.max(48, Math.round(B.h * cell)), f = start("frame", w, h), fn = f.n, fa = f.a, fb = f.b, x = Aq.x;
        for (let i = 0; i < n; i++) { const px = Math.min(w - 1, (x[i] * w) | 0), py = ((1 - L[i]) * (h - 1) + 0.5) | 0; if (py >= 0 && py < h) { const q = py * w + px; fn[q]++; fa[q] += a[i]; fb[q] += b[i]; } }
      }
      if (boxes.set && clips) {
        const B = boxes.set, cw = B.w / clips.length;
        for (const c of clips) { if (!c.A || !c.A.n) continue; const cl = cellOf(c.A.n * 4), w = Math.max(24, Math.round((cw - 6) * cl)), h = Math.max(40, Math.round(B.h * cl)); c.f = fit(c.f || Field(), w, h); fillPlume(c.f, c.A, w, h, (w / 2) / (O.reach * SETZ)); }
      }
    }
    const lightOf = (h) => (y) => 0.52 + 0.42 * (1 - y / (h - 1));
    function develop() {
      const Aq = shown(); if (!Aq || !Aq.n) return;
      const n = Aq.n * (O.hold > 0 ? 1 / (1 - clamp(O.hold, 0, 0.97)) : 1);
      if (boxes.crown) {
        const f = F.crown, s = f.w;
        if (!f.lut || f.lutKey !== s + ":" + O.reach + ":" + O.warm) {   // the wheel's own colors, by place
          f.lut = new Uint8Array(s * s * 3); f.lutKey = s + ":" + O.reach + ":" + O.warm;
          const c = [0, 0, 0], k = O.reach / (s / 2), sg = sign();
          for (let y = 0, q = 0; y < s; y++) for (let x = 0; x < s; x++, q += 3) { const w = sg * (x + 0.5 - s / 2) * k, t = -(y + 0.5 - s / 2) * k, C = Math.hypot(w, t), m = lift(C) * 0.72 + 0.28; paint(0.8, (w * CW + t * SW) * m, (w * SW - t * CW) * m, c); f.lut[q] = c[0]; f.lut[q + 1] = c[1]; f.lut[q + 2] = c[2]; }
        }
        soften(f, false);
        const lut = f.lut;
        expose(f, n / (s * s), 0.11 * O.gain, (x, y, c) => { const q = (y * s + x) * 3; c[0] = lut[q]; c[1] = lut[q + 1]; c[2] = lut[q + 2]; });
      }
      if (boxes.plume) { const f = F.plume; soften(f, true); expose(f, n / (f.w * f.h), 0.085 * O.gain, null, lightOf(f.h)); }
      if (boxes.frame) { const f = F.frame; soften(f, true); expose(f, n / (f.w * f.h), 0.11 * O.gain, null, lightOf(f.h)); }
      if (boxes.set && clips) for (const c of clips) if (c.f && c.f.n && c.A && c.A.n) { soften(c.f, true); expose(c.f, c.A.n / (c.f.w * c.f.h), 0.085 * O.gain, null, lightOf(c.f.h)); }
    }
    /* the film so far: one column of tones for the moment `t` (0 to 1 through the clip) */
    function remember(Aq, t) {
      if (!Aq || !Aq.n || !(t >= 0 && t <= 1)) return;
      const col = Math.min(TC - 1, Math.round(t * (TC - 1))), tn = Aq.tone.n, ta = Aq.tone.a, tb = Aq.tone.b, per = TB / TR;
      const from = past.col != null && col > past.col && col - past.col <= TC * 0.06 ? past.col + 1 : col;   // played on from the frame before: no gaps between them
      for (let j = 0; j < TR; j++) { let v = 0, x = 0, y = 0; for (let q = 0; q < per; q++) { const i = j * per + q; v += tn[i]; x += ta[i]; y += tb[i]; } for (let cc = from; cc <= col; cc++) { const o = j * TC + cc; past.n[o] = v / Aq.n; past.a[o] = v ? x / v : 0; past.b[o] = v ? y / v : 0; } }
      for (let cc = from; cc <= col; cc++) { past.mid[cc] = Aq.median; past.lo[cc] = Aq.black; past.hi[cc] = Aq.white; past.has[cc] = 1; }
      past.col = col; past.now = t; past.any = true; past.stale = true;
    }

    // ---- the picture of it
    const P = (v) => Math.round(v * dpr);                 // CSS px -> canvas px
    const hair = () => Math.max(1, Math.round(dpr));
    const half = () => 0.5 * (hair() % 2);
    function lay(f, x, y, w, h) {                         // a field onto the page, with its light round it
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
      if (O.glow > 0) {
        const s = F.small, sw = Math.max(8, Math.round(f.w / 5)), sh = Math.max(8, Math.round(f.h / 5)), sx = s.getContext("2d");
        if (s.width !== sw || s.height !== sh) { s.width = sw; s.height = sh; } else sx.clearRect(0, 0, sw, sh);
        sx.imageSmoothingEnabled = true; sx.imageSmoothingQuality = "high"; sx.drawImage(f.cv, 0, 0, sw, sh);
        g.save(); g.globalCompositeOperation = "lighter"; g.globalAlpha = 0.42 * O.glow; g.drawImage(s, x, y, w, h); g.restore();
      }
      g.drawImage(f.cv, x, y, w, h);
    }
    function text(s, x, y, color, size, align, weight) { g.font = (weight || 400) + " " + P(size || 10) + "px " + font; g.fillStyle = color; g.textAlign = align || "left"; g.textBaseline = "middle"; g.fillText(s, P(x), P(y)); }
    function line(x1, y1, x2, y2, color, wd) { g.strokeStyle = color; g.lineWidth = wd || hair(); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
    function dot(x, y, r, fill, edge) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = fill; g.fill(); if (edge) { g.strokeStyle = edge; g.lineWidth = dpr; g.stroke(); } }
    const grey = (l) => { const v = Math.round(96 + 159 * l); return "rgb(" + v + "," + v + "," + v + ")"; };

    function drawCrown() {
      const B = boxes.crown; if (!B) return;
      const Aq = shown(), cx = P(B.cx), cy = P(B.cy), r = P(B.r), k = r / O.reach, sg = sign(), GM = gamut(), hw = hair(), c = [0, 0, 0];
      const at = (a, b) => { const w = a * CW + b * SW, t = a * SW - b * CW; return [cx + sg * w * k, cy - t * k]; };
      g.save(); g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.clip();
      g.fillStyle = "rgba(255,255,255,0.022)"; g.fillRect(cx - r, cy - r, 2 * r, 2 * r);
      for (let i = 1; i * 0.05 < O.reach - 0.004; i++) { g.strokeStyle = i % 2 ? ink.faint : ink.line; g.lineWidth = hw; g.beginPath(); g.arc(cx, cy, i * 0.05 * k, 0, TAU); g.stroke(); }
      line(cx - r, cy + half(), cx + r, cy + half(), ink.line); line(cx + half(), cy - r, cx + half(), cy + r, ink.line);
      if (O.gamut) {   // what the screen can show
        g.beginPath(); for (let h = 0; h <= 360; h++) { const C = GM.foot[h % 360], p = at(C * Math.cos(h * RAD), C * Math.sin(h * RAD)); if (h) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); } g.closePath();
        g.strokeStyle = ink.line; g.lineWidth = hw; g.stroke();
      }
      if (B.r > 64 && O.labels) { g.font = "400 " + P(9.5) + "px " + font; g.textBaseline = "middle"; g.fillStyle = ink.dim; g.textAlign = sg > 0 ? "left" : "right"; g.fillText("Cool", cx - sg * (r - 7 * dpr), cy - 8 * dpr); g.textAlign = sg > 0 ? "right" : "left"; g.fillText("Warm", cx + sg * (r - 7 * dpr), cy - 8 * dpr); }
      if (RC && RC.crown) under(RC.crown, cx - r, cy - r, 2 * r, 2 * r);
      if (Aq && Aq.n && F.crown.cv && F.crown.n) lay(F.crown, cx - r, cy - r, 2 * r, 2 * r);
      if (RC && RC.crown) contour(RC.crown, cx - r, cy - r, 2 * r, 2 * r);
      g.restore();
      g.strokeStyle = ink.strong; g.lineWidth = hw; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.stroke();
      // the six corners of the screen's colors, each in its own color
      if (B.r >= 42) for (const m of GM.marks) { const C = Math.hypot(m.a, m.b), inside = C < O.reach * 0.97, rr = inside ? C * k : r, ua = m.a / C, ub = m.b / C; paint(0.78, m.a * 0.62, m.b * 0.62, c);
        if (inside) { const p = at(ua * C, ub * C); dot(p[0], p[1], 1.6 * dpr, css(c, 0.95)); }
        const d = (rr + (inside ? 9 : -9) * dpr) / k, q = at(ua * d, ub * d);
        g.font = "500 " + P(9.5) + "px " + font; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = css(c, 0.9); g.fillText(m.name, q[0], q[1]); }
      // the hue ring: how much of each color there is
      if (O.ring && Aq && Aq.n) {
        const hb = Aq.hue; let mx = 1e-9; for (let i = 0; i < HB; i++) mx = Math.max(mx, hb[i]);
        const r0 = r + 4 * dpr, tall = 9 * dpr;
        for (let i = 0; i < HB; i++) { const v = hb[i]; if (v < mx * 0.004) continue; const h = (i + 0.5) * 360 / HB, len = tall * Math.sqrt(v / mx); paint(0.8, 0.13 * Math.cos(h * RAD), 0.13 * Math.sin(h * RAD), c);
          const p0 = at(Math.cos((h - 1.02) * RAD), Math.sin((h - 1.02) * RAD)), a0 = Math.atan2(p0[1] - cy, p0[0] - cx), p1 = at(Math.cos((h + 1.02) * RAD), Math.sin((h + 1.02) * RAD)), a1 = Math.atan2(p1[1] - cy, p1[0] - cx);
          let turn = a1 - a0; if (turn > Math.PI) turn -= TAU; if (turn < -Math.PI) turn += TAU;
          g.fillStyle = css(c, 0.9); g.beginPath(); g.arc(cx, cy, r0, a0, a0 + turn, turn < 0); g.arc(cx, cy, r0 + Math.max(dpr, len), a0 + turn, a0, turn > 0); g.closePath(); g.fill(); }
      }
      g.save(); g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.clip();
      // skin, measured from the picture's own neutral at the lightness skin has
      if (O.skin) {
        const o = Aq && Aq.n ? Aq.at(Aq.skin ? Aq.skin.L : 0.66) : [0, 0, 1], edge = (h, C) => at(o[0] + C * Math.cos(h * RAD), o[1] + C * Math.sin(h * RAD));
        g.beginPath(); for (let h = SKIN[0]; h <= SKIN[1]; h += 2) { const p = edge(h, SKIN[3]); if (h === SKIN[0]) g.moveTo(p[0], p[1]); else g.lineTo(p[0], p[1]); } for (let h = SKIN[1]; h >= SKIN[0]; h -= 2) { const p = edge(h, SKIN[2]); g.lineTo(p[0], p[1]); } g.closePath();
        g.fillStyle = "rgba(255,255,255,0.03)"; g.fill(); g.strokeStyle = "rgba(255,255,255,0.34)"; g.lineWidth = hw; g.setLineDash([3 * dpr, 3 * dpr]); g.stroke(); g.setLineDash([]);
        const p0 = edge(SKIN[4], SKIN[2]), p1 = edge(SKIN[4], SKIN[3]); line(p0[0], p0[1], p1[0], p1[1], "rgba(255,255,255,0.34)");
        if (B.r > 64 && O.labels) { const q = edge(SKIN[1] + 9, SKIN[3] - 0.012); g.font = "400 " + P(9) + "px " + font; g.fillStyle = ink.dim; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("Skin", q[0], q[1]); }
      }
      if (O.skin && Aq && Aq.n && Aq.skin && Aq.skin.sure) { const p = at(Aq.skin.a, Aq.skin.b); paint(clamp(Aq.skin.L, 0.45, 0.9), Aq.skin.a, Aq.skin.b, c); dot(p[0], p[1], 4.2 * dpr, css(c, 1)); g.strokeStyle = "rgba(0,0,0,0.55)"; g.lineWidth = 2.6 * dpr; g.stroke(); g.strokeStyle = "#fff"; g.lineWidth = 1.2 * dpr; g.stroke(); }
      // the colors that make up the picture
      if (O.colors && Aq && Aq.n) for (const e of Aq.colors) { const p = at(e.a, e.b); paint(clamp(e.L, 0.4, 0.92), e.a, e.b, c); const rr = (2 + 4.5 * Math.sqrt(e.share)) * dpr; dot(p[0], p[1], rr, css(c, 1)); g.strokeStyle = "rgba(0,0,0,0.45)"; g.lineWidth = 2 * dpr; g.stroke(); g.strokeStyle = "rgba(255,255,255,0.85)"; g.lineWidth = 0.8 * dpr; g.stroke(); }
      // the spine from above: its dark end, its middle and its light end
      const above = (Aq2, ghost) => {
        const pts = []; for (let l = 0.1; l <= 0.95; l += 0.025) { const s = Aq2.at(l); if (s[2] > 0.15) pts.push(at(s[0], s[1]).concat(l)); }
        if (pts.length > 1) { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.lineJoin = "round"; if (ghost) g.setLineDash([2 * dpr, 2.5 * dpr]); else { g.strokeStyle = "rgba(0,0,0,0.55)"; g.lineWidth = 3 * dpr; g.stroke(); } g.strokeStyle = "rgba(255,255,255," + (ghost ? 0.7 : 0.9) + ")"; g.lineWidth = dpr; g.stroke(); g.setLineDash([]); }
        if (!ghost) for (const l of [0.25, MID, 0.86]) { const s = Aq2.at(l); if (s[2] < 0.15) continue; const p = at(s[0], s[1]); dot(p[0], p[1], 2.7 * dpr, grey(l), "rgba(0,0,0,0.7)"); }
      };
      if (O.spine && R && R.n) above(R, true);
      if (O.spine && Aq && Aq.n) above(Aq, false);
      /* what was done: the color of the shade, the middle and the light, from where the reference has them to where
         the picture has them. Drawn only where the step is large enough to be seen on the crown. */
      if (O.arrows && O.spine && R && R.n && Aq && Aq.n && Aq !== R) for (const l of [0.25, MID, 0.86]) {
        const s0 = R.at(l), s1 = Aq.at(l); if (s0[2] < 0.15 || s1[2] < 0.15) continue;
        const p = at(s0[0], s0[1]), q = at(s1[0], s1[1]), dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy); if (len < 7 * dpr) continue;
        const ux = dx / len, uy = dy / len, hx = q[0] - ux * 3.2 * dpr, hy = q[1] - uy * 3.2 * dpr, a = 4.6 * dpr, col = grey(l);
        const path = () => { g.beginPath(); g.moveTo(p[0] + ux * 3 * dpr, p[1] + uy * 3 * dpr); g.lineTo(hx, hy); g.moveTo(hx - ux * a - uy * a * 0.55, hy - uy * a + ux * a * 0.55); g.lineTo(hx, hy); g.lineTo(hx - ux * a + uy * a * 0.55, hy - uy * a - ux * a * 0.55); };
        g.lineCap = "round"; g.lineJoin = "round"; path(); g.strokeStyle = "rgba(0,0,0,0.6)"; g.lineWidth = 3.4 * dpr; g.stroke(); path(); g.strokeStyle = col; g.lineWidth = 1.4 * dpr; g.stroke(); g.lineCap = "butt";
      }
      // pointing
      if (hover) { const pk = hover; g.strokeStyle = "rgba(255,255,255,0.85)"; g.lineWidth = dpr;
        if (pk.view === "crown") { const p = at(pk.a, pk.b); g.beginPath(); g.arc(p[0], p[1], pk.radius * k, 0, TAU); g.stroke(); }
        else if (pk.view === "plume" || (pk.view === "set" && pk.warm != null)) { const x = cx + sg * pk.warm * k; line(x, cy - r, x, cy + r, "rgba(255,255,255,0.4)", dpr); } }
      if (probe) { const p = at(probe.a, probe.b); g.beginPath(); g.arc(p[0], p[1], 5.5 * dpr, 0, TAU); g.strokeStyle = "rgba(0,0,0,0.7)"; g.lineWidth = 3 * dpr; g.stroke(); g.strokeStyle = "#fff"; g.lineWidth = 1.4 * dpr; g.stroke(); }
      g.restore();
    }

    /* the spine: a light line with a dark edge, wearing the color of the cast it shows, fading where the picture has no
       neutrals to judge by */
    function spine(Aq, X, Y, ghost, thin) {
      const pts = []; for (let l = 0.05; l <= 0.975; l += 0.0125) { const s = Aq.at(l); pts.push([X(s[0] * CW + s[1] * SW), Y(l), s[2], s[0], s[1]]); }
      const run = (wd, colr, al) => { g.lineCap = "round"; for (let i = 1; i < pts.length; i++) { const p = pts[i - 1], q = pts[i], sure = Math.min(p[2], q[2]); if (sure < 0.08) continue; const cc = colr(q); if (!cc) continue; g.globalAlpha = al * (0.2 + 0.8 * sure); g.strokeStyle = cc; g.lineWidth = wd; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); } g.globalAlpha = 1; g.lineCap = "butt"; };
      if (ghost) {   // the reference's spine: one dotted line
        g.beginPath(); let on = false; for (const q of pts) { if (q[2] < 0.12) { on = false; continue; } if (on) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); on = true; }
        g.lineJoin = "round"; g.setLineDash([1.5 * dpr, 3 * dpr]); g.lineCap = "round"; g.strokeStyle = "rgba(0,0,0,0.45)"; g.lineWidth = 3 * dpr; g.stroke(); g.strokeStyle = "rgba(255,255,255,0.85)"; g.lineWidth = 1.5 * dpr; g.stroke(); g.setLineDash([]); g.lineCap = "butt"; return;
      }
      const c = [0, 0, 0];
      run((thin ? 4.5 : 7.5) * dpr, (q) => { const C = Math.hypot(q[3], q[4]); if (C < 0.01) return null; const m = Math.min(0.17, C * 6) / C; paint(0.74, q[3] * m, q[4] * m, c); return css(c, Math.min(1, (C - 0.01) / 0.028)); }, 0.75);
      run((thin ? 2.4 : 3.6) * dpr, () => "rgba(0,0,0,0.5)", 1);
      run((thin ? 1.15 : 1.6) * dpr, () => "#fff", 0.97);
    }
    function scale(B, quiet) {     // the lightness scale, in stops from mid grey
      const x0 = P(B.x), x1 = P(B.x + B.w), y0 = P(B.y), h = P(B.h);
      const ys = {}; for (let s = -6; s <= 2; s++) { ys[s] = Math.round(y0 + (1 - lightOfStops(s)) * h) + half(); line(x0, ys[s], x1, ys[s], s === 0 ? ink.strong : s > -4 || s === -6 ? ink.line : ink.faint); }
      if (!quiet && O.labels) { const put = []; for (const s of [0, 2, -2, -4, 1, -1, -6, -3]) { if (put.some((y) => Math.abs(y - ys[s]) < 11.5 * dpr)) continue; put.push(ys[s]); text((s > 0 ? "+" : s < 0 ? "−" : "") + Math.abs(s), B.x - 6, ys[s] / dpr, s === 0 ? ink.text : ink.dim, 9.5, "right"); } }
      line(x0, y0 + 0.5, x1, y0 + 0.5, ink.strong); line(x0, y0 + h - 0.5, x1, y0 + h - 0.5, ink.strong);
    }
    function clipping(Aq, x0, y0, w, h) {   // light on the edge that is hit
      if (Aq.clipHi > 0.002) { g.fillStyle = "rgba(255,255,255," + clamp(0.25 + Aq.clipHi * 5, 0, 0.9) + ")"; g.fillRect(x0, y0, w, 1.5 * dpr); }
      if (Aq.clipLo > 0.002) { g.fillStyle = "rgba(255,255,255," + clamp(0.25 + Aq.clipLo * 5, 0, 0.9) + ")"; g.fillRect(x0, y0 + h - 1.5 * dpr, w, 1.5 * dpr); }
    }
    function drawPlume() {
      const B = boxes.plume; if (!B) return;
      const x0 = P(B.x), y0 = P(B.y), w = P(B.w), h = P(B.h), mid = P(B.mid), k = P(B.k) / O.reach, sg = sign(), GM = gamut(), hw = hair(), c = [0, 0, 0];
      const X = (wv) => mid + sg * wv * k, Y = (l) => y0 + (1 - l) * h;
      scale(B);
      g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip();
      line(mid + half(), y0, mid + half(), y0 + h, ink.line);
      if (O.gamut) {   // the widest a picture can be at each tone
        g.beginPath(); for (let j = 0; j <= 128; j++) { if (j) g.lineTo(X(GM.hi[j]), Y(j / 128)); else g.moveTo(X(GM.hi[j]), Y(0)); } for (let j = 128; j >= 0; j--) g.lineTo(X(GM.lo[j]), Y(j / 128)); g.closePath();
        g.strokeStyle = ink.line; g.lineWidth = hw; g.stroke();
      }
      if (RC && RC.plume) under(RC.plume, x0, y0, w, h);
      if (A && A.n && F.plume.cv && F.plume.n) lay(F.plume, x0, y0, w, h);
      if (RC && RC.plume) contour(RC.plume, x0, y0, w, h);
      if (O.colors && A && A.n) for (const e of A.colors) { paint(clamp(e.L, 0.4, 0.92), e.a, e.b, c); const rr = (2 + 4.5 * Math.sqrt(e.share)) * dpr; dot(X(e.a * CW + e.b * SW), Y(e.L), rr, css(c, 1)); g.strokeStyle = "rgba(0,0,0,0.45)"; g.lineWidth = 2 * dpr; g.stroke(); g.strokeStyle = "rgba(255,255,255,0.85)"; g.lineWidth = 0.8 * dpr; g.stroke(); }
      if (O.spine && R && R.n) spine(R, X, Y, true);
      if (O.spine && A && A.n) spine(A, X, Y, false);
      if (O.skin && A && A.n && A.skin && A.skin.sure) { const k = A.skin; paint(clamp(k.L, 0.45, 0.9), k.a, k.b, c); dot(X(k.a * CW + k.b * SW), Y(k.L), 4.2 * dpr, css(c, 1)); g.strokeStyle = "rgba(0,0,0,0.55)"; g.lineWidth = 2.6 * dpr; g.stroke(); g.strokeStyle = "#fff"; g.lineWidth = 1.2 * dpr; g.stroke(); }
      if (hover) { const pk = hover; g.strokeStyle = "rgba(255,255,255,0.85)"; g.lineWidth = dpr;
        if (pk.view === "plume") g.strokeRect(X(pk.warm) - pk.radius * k, Y(pk.L + pk.tall), 2 * pk.radius * k, 2 * pk.tall * h);
        else if (pk.view === "crown") { const wv = pk.a * CW + pk.b * SW; g.fillStyle = "rgba(255,255,255,0.07)"; g.fillRect(Math.min(X(wv - pk.radius), X(wv + pk.radius)), y0, 2 * pk.radius * k, h); }
        else if (pk.view === "frame") { g.fillStyle = "rgba(255,255,255,0.07)"; g.fillRect(x0, Y(pk.L + pk.tall), w, 2 * pk.tall * h); } }
      if (probe) { const p = [X(probe.a * CW + probe.b * SW), Y(probe.L)]; g.beginPath(); g.arc(p[0], p[1], 5.5 * dpr, 0, TAU); g.strokeStyle = "rgba(0,0,0,0.7)"; g.lineWidth = 3 * dpr; g.stroke(); g.strokeStyle = "#fff"; g.lineWidth = 1.4 * dpr; g.stroke(); }
      if (A && A.n) clipping(A, x0, y0, w, h);
      g.restore();
      if (O.labels) { text(sg > 0 ? "Cool" : "Warm", B.x + 1, B.y + B.h + 9, ink.dim, 9.5, "left"); text(sg > 0 ? "Warm" : "Cool", B.x + B.w - 1, B.y + B.h + 9, ink.dim, 9.5, "right"); }
    }
    /* how much of the picture is at each tone, in the color it has there; black point, middle and white point */
    function drawTones() {
      const B = boxes.tones; if (!B || !A || !A.n) return;
      const x0 = P(B.x), y0 = P(B.y), w = P(B.w), h = P(B.h), tn = A.tone.n, c = [0, 0, 0]; let mx = 1; for (let i = 0; i < TB; i++) mx = Math.max(mx, tn[i]);
      const bh = h / TB;
      for (let i = 0; i < TB; i++) { const v = tn[i]; if (!v) continue; const ma = A.tone.a[i] / v, mb = A.tone.b[i] / v, s = lift(Math.hypot(ma, mb)); paintFast(0.5 + 0.42 * (i + 0.5) / TB, ma * s, mb * s, c); g.fillStyle = css(c, 0.85); const len = Math.max(dpr, (w - 5 * dpr) * Math.sqrt(v / mx)); g.fillRect(x0, y0 + h - (i + 1) * bh, len, Math.ceil(bh)); }
      for (const l of [A.black, A.median, A.white]) { const y = y0 + (1 - l) * h; g.fillStyle = ink.bright; g.beginPath(); g.moveTo(x0 + w - 5 * dpr, y); g.lineTo(x0 + w, y - 3 * dpr); g.lineTo(x0 + w, y + 3 * dpr); g.closePath(); g.fill(); }
    }
    function drawFrame() {
      const B = boxes.frame; if (!B) return;
      const x0 = P(B.x), y0 = P(B.y), w = P(B.w), h = P(B.h);
      scale(B, !!boxes.plume && boxes.plume.y === B.y);
      g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip();
      if (A && A.n && F.frame.cv && F.frame.n) lay(F.frame, x0, y0, w, h);
      if (hover) { const pk = hover;
        if (pk.view === "frame") { g.strokeStyle = "rgba(255,255,255,0.85)"; g.lineWidth = dpr; g.strokeRect(x0 + (pk.x - pk.wide) * w, y0 + (1 - pk.L - pk.tall) * h, 2 * pk.wide * w, 2 * pk.tall * h); }
        else if (pk.view === "plume") { g.fillStyle = "rgba(255,255,255,0.07)"; g.fillRect(x0, y0 + (1 - pk.L - pk.tall) * h, w, 2 * pk.tall * h); } }
      if (probe) { const y = y0 + (1 - probe.L) * h; line(x0, y, x0 + w, y, "rgba(255,255,255,0.8)", dpr); if (probe.x != null) line(x0 + probe.x * w, y0, x0 + probe.x * w, y0 + h, "rgba(255,255,255,0.4)", dpr); }
      if (A && A.n) clipping(A, x0, y0, w, h);
      g.restore();
      if (O.labels) { text("Left of the picture", B.x + 1, B.y + B.h + 9, ink.dim, 9.5, "left"); text("Right", B.x + B.w - 1, B.y + B.h + 9, ink.dim, 9.5, "right"); }
    }
    /* the film so far: its tones through time, in their own color, with the middle tone drawn through them */
    function drawTime() {
      const B = boxes.time; if (!B) return;
      const x0 = P(B.x), y0 = P(B.y), w = P(B.w), h = P(B.h), c = [0, 0, 0];
      scale(B, (!!boxes.plume && boxes.plume.y === B.y) || (!!boxes.frame && boxes.frame.y === B.y));
      if (past.any) {
        if (!past.cv) { past.cv = D.createElement("canvas"); past.cv.width = TC; past.cv.height = TR; past.img = past.cv.getContext("2d").createImageData(TC, TR); past.stale = true; }
        if (past.stale) { const d = past.img.data; for (let j = 0; j < TR; j++) for (let i = 0; i < TC; i++) { const o = ((TR - 1 - j) * TC + i) * 4, q = j * TC + i, v = past.has[i] ? past.n[q] : 0; if (v <= 0) { d[o + 3] = 0; continue; } const s = lift(Math.hypot(past.a[q], past.b[q])); paintFast(0.52 + 0.42 * (j + 0.5) / TR, past.a[q] * s, past.b[q] * s, c); d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = (255 * (1 - Math.exp(-Math.pow(v * TR * 0.55, 0.8)))) | 0; } past.cv.getContext("2d").putImageData(past.img, 0, 0); past.stale = false; }
        g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip();
        g.imageSmoothingEnabled = true; g.drawImage(past.cv, x0, y0, w, h);
        const tr = (arr, colr, wd) => { g.strokeStyle = colr; g.lineWidth = wd; g.lineJoin = "round"; g.beginPath(); let on = false; for (let i = 0; i < TC; i++) { if (!past.has[i]) { on = false; continue; } const x = x0 + (i + 0.5) / TC * w, y = y0 + (1 - arr[i]) * h; if (on) g.lineTo(x, y); else g.moveTo(x, y); on = true; } g.stroke(); };
        tr(past.mid, "rgba(0,0,0,0.5)", 3 * dpr); tr(past.mid, "rgba(255,255,255,0.95)", 1.3 * dpr);
        if (past.now >= 0) line(x0 + past.now * w, y0, x0 + past.now * w, y0 + h, "rgba(255,255,255,0.55)", dpr);
        g.restore();
      }
      if (O.labels) { text("Start", B.x + 1, B.y + B.h + 9, ink.dim, 9.5, "left"); text("End of the clip", B.x + B.w - 1, B.y + B.h + 9, ink.dim, 9.5, "right"); }
    }
    /* several clips: each one's plume beside the others, on one scale. Clips that match have the same feather. */
    function drawSet() {
      const B = boxes.set; if (!B || !clips) return;
      const n = clips.length, cw = B.w / n, sg = sign();
      scale(B);
      clips.forEach((cl, i) => {
        const x = B.x + i * cw, x0 = P(x + 3), y0 = P(B.y), w = P(cw - 6), h = P(B.h), mid = x0 + w / 2, k = (w / 2) / (O.reach * SETZ);
        const X = (wv) => mid + sg * wv * k, Y = (l) => y0 + (1 - l) * h, on = chosen === cl;
        if (on) { g.fillStyle = "rgba(255,255,255,0.05)"; g.fillRect(P(x), y0, P(cw), h); }
        g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip();
        line(Math.round(mid) + half(), y0, Math.round(mid) + half(), y0 + h, ink.line);
        if (cl.f && cl.f.cv && cl.f.n && cl.A && cl.A.n) lay(cl.f, x0, y0, w, h);
        if (O.spine && R && R.n) spine(R, X, Y, true, true);
        if (O.spine && cl.A && cl.A.n) spine(cl.A, X, Y, false, cw < 150);
        if (cl.A && cl.A.n) { clipping(cl.A, x0, y0, w, h); for (const l of [cl.A.black, cl.A.median, cl.A.white]) { const y = Y(l); g.fillStyle = ink.bright; g.beginPath(); g.moveTo(x0 + w - 4 * dpr, y); g.lineTo(x0 + w, y - 2.5 * dpr); g.lineTo(x0 + w, y + 2.5 * dpr); g.closePath(); g.fill(); } }
        g.restore();
        if (O.labels) text(cl.label != null ? String(cl.label) : String(i + 1), x + cw / 2, B.y + B.h + 9, on ? ink.bright : ink.dim, 9.5, "center", on ? 600 : 400);
      });
    }
    /* the reference: a soft shape under the picture's marks, and the outline of where most of it lies */
    function under(c, x, y, w, h) { if (!c.cv) return; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high"; g.drawImage(c.cv, x, y, w, h); }
    function contour(c, x, y, w, h) {
      g.save(); g.translate(x, y); g.scale(w / c.w, h / c.h);
      g.lineWidth = dpr / (w / c.w); g.strokeStyle = "rgba(255,255,255,0.5)"; g.lineJoin = "round"; g.lineCap = "round";
      g.beginPath(); for (const s of c.segs) { g.moveTo(s[0], s[1]); g.lineTo(s[2], s[3]); } g.stroke();
      g.restore();
    }
    function says(pk) {            // what the pointer is on, in words
      if (!pk) return "";
      if (pk.view === "crown") { const C = Math.hypot(pk.a, pk.b); return C < 0.015 ? "neutral" : hueName(Math.atan2(pk.b, pk.a) / RAD) + ", chroma " + (100 * C).toFixed(0); }
      const tone = pk.L > 0.03 ? f1(stopsOf(pk.L)) + " st" : "black";
      if (pk.view === "plume" || pk.view === "set") return tone + (pk.warm == null ? "" : ", " + (Math.abs(pk.warm) < 0.01 ? "neutral" : (100 * Math.abs(pk.warm)).toFixed(0) + (pk.warm > 0 ? " warm" : " cool")));
      if (pk.view === "time") return tone + ", " + Math.round(100 * clamp(pk.t, 0, 1)) + "% through";
      return tone;
    }
    function draw() {
      raf = 0; if (gone) return;
      if (Math.min(3, G.devicePixelRatio || 1) !== dpr) { api.resize(); return; }
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
      if (ink.ground) { g.fillStyle = ink.ground; g.fillRect(0, 0, cv.width, cv.height); }
      if (W < 60 || H < 60) return;   // no room to draw in (a panel that is closed, or not laid out yet)
      drawPlume(); drawTones(); drawFrame(); drawTime(); drawSet(); drawCrown(); drawLit();
      if (O.readout) { const r = api.reading();
        if (r) { const b = r.balance.all, cast = Math.hypot(b.warm, b.magenta);
          const parts = [f1(r.exposure) + " st", r.range.toFixed(1) + " st range", r.balance.all.share < 0.01 ? "No neutrals" : cast < 1 ? "Neutral" : cast.toFixed(1) + " " + (Math.abs(b.warm) >= Math.abs(b.magenta) ? (b.warm > 0 ? "warm" : "cool") : b.magenta > 0 ? "magenta" : "green"), "Chroma " + r.chroma.toFixed(1)];
          if (r.clipped > 0.0005) parts.push((r.clipped < 0.01 ? (r.clipped * 100).toFixed(1) : Math.round(r.clipped * 100)) + "% clipped");
          if (r.crushed > 0.0005) parts.push((r.crushed < 0.01 ? (r.crushed * 100).toFixed(1) : Math.round(r.crushed * 100)) + "% crushed");
          text(parts.join("   "), 10, H - 11, ink.text, 10.5, "left"); }
        if (hover) text(says(hover).replace(/^[a-z]/, (ch) => ch.toUpperCase()), W - 10, H - 11, ink.bright, 10.5, "right"); }
    }
    const ask = () => { if (!raf && !gone) raf = requestAnimationFrame(draw); };

    /* Outline of a field at the level that holds most of it: marching squares over a softened copy. */
    function outline(f, share) {
      const w = f.w, h = f.h, v = f.n, sorted = Array.from(v).filter((x) => x > 0).sort((p, q) => q - p);
      if (!sorted.length) return null;
      let tot = 0; for (const x of sorted) tot += x; let acc = 0, lev = sorted[sorted.length - 1]; for (const x of sorted) { acc += x; if (acc >= tot * share) { lev = x; break; } }
      const segs = [], at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : v[y * w + x]), cut = (p, q) => (lev - p) / (q - p || 1e-9);
      for (let y = -1; y < h; y++) for (let x = -1; x < w; x++) {
        const a = at(x, y), b = at(x + 1, y), c = at(x + 1, y + 1), d = at(x, y + 1), k = (a > lev ? 1 : 0) | (b > lev ? 2 : 0) | (c > lev ? 4 : 0) | (d > lev ? 8 : 0);
        if (!k || k === 15) continue;
        const T = [x + 0.5 + cut(a, b), y + 0.5], Rr = [x + 1.5, y + 0.5 + cut(b, c)], Bm = [x + 0.5 + cut(d, c), y + 1.5], Lf = [x + 0.5, y + 0.5 + cut(a, d)];
        const add = (p, q) => segs.push([p[0], p[1], q[0], q[1]]);
        switch (k) { case 1: case 14: add(Lf, T); break; case 2: case 13: add(T, Rr); break; case 3: case 12: add(Lf, Rr); break; case 4: case 11: add(Rr, Bm); break; case 6: case 9: add(T, Bm); break; case 7: case 8: add(Lf, Bm); break; case 5: add(Lf, T); add(Rr, Bm); break; case 10: add(T, Rr); add(Lf, Bm); break; }
      }
      return { w, h, segs, lev };
    }
    function ghost() {     // the reference, measured into small fields of its own and kept as outlines
      RC = null; if (!R || !R.n) return;
      RC = {};
      const sg = sign();
      const shape = (f) => { for (let i = 0; i < 5; i++) soften(f, false); const o = outline(f, 0.9); if (o) { let mx = 0; for (let i = 0; i < f.n.length; i++) mx = Math.max(mx, f.n[i]); const d = f.img.data; for (let i = 0, q = 0; i < f.n.length; i++, q += 4) { d[q] = d[q + 1] = d[q + 2] = 255; d[q + 3] = f.n[i] > o.lev ? 26 + 34 * Math.sqrt((f.n[i] - o.lev) / (mx - o.lev || 1)) : 26 * f.n[i] / (o.lev || 1); } f.cx.putImageData(f.img, 0, 0); o.cv = f.cv; } return o; };
      if (boxes.crown) { const s = Math.max(40, Math.min(120, Math.round(boxes.crown.r))), f = fit(Field(), s, s), k = (s / 2) / O.reach, c0 = s / 2; for (let i = 0; i < R.n; i++) { const w = R.a[i] * CW + R.b[i] * SW, t = R.a[i] * SW - R.b[i] * CW, px = (c0 + sg * w * k) | 0, py = (c0 - t * k) | 0; if (px >= 0 && py >= 0 && px < s && py < s) f.n[py * s + px]++; } RC.crown = shape(f); }
      if (boxes.plume) { const B = boxes.plume, w = Math.max(40, Math.min(120, Math.round(B.w / 2))), h = Math.max(40, Math.min(150, Math.round(B.h / 2))), f = fit(Field(), w, h); fillPlume(f, R, w, h, (B.k / B.w) * w / O.reach); RC.plume = shape(f); }
    }

    // ---- the parts, by name
    /* Which part of the scope a place is on: { part, view } with part one of crown, ring, skin, middle, plume, spine,
       edge, frame, time, clip (with index and clip), scale, readout. For a guide that says what each part is. */
    function partAt(x, y) {
      const c = boxes.crown, p = boxes.plume, t = boxes.tones, f = boxes.frame, tm = boxes.time, s = boxes.set, sg = sign(), Aq = shown();
      const inBox = (b, l, r2) => b && x >= b.x - (l || 0) && x <= b.x + b.w + (r2 || 0) && y >= b.y && y <= b.y + b.h;
      if (O.readout && y >= H - 21) return { part: "readout" };
      if (c) {
        const d = Math.hypot(x - c.cx, y - c.cy);
        if (d <= c.r) {
          const k = c.r / O.reach, w = sg * (x - c.cx) / k, tt = -(y - c.cy) / k, a = w * CW + tt * SW, b = w * SW - tt * CW;
          if (O.spine && Aq && Aq.n && Math.hypot(a - Aq.spine.all[0], b - Aq.spine.all[1]) * k <= 10) return { part: "middle", view: "crown" };
          if (O.skin) { const o = Aq && Aq.n ? Aq.at(Aq.skin ? Aq.skin.L : 0.66) : [0, 0, 1], da = a - o[0], db = b - o[1], C = Math.hypot(da, db), h = (Math.atan2(db, da) / RAD + 360) % 360; if (C >= SKIN[2] - 0.004 && C <= SKIN[3] + 0.004 && h >= SKIN[0] - 2 && h <= SKIN[1] + 2) return { part: "skin", view: "crown" }; }
          return { part: "crown", view: "crown" };
        }
        if (O.ring && d <= c.r + 17) return { part: "ring", view: "crown" };
      }
      if (inBox(p, 22)) {
        if (x < p.x) return { part: "scale", view: "plume" };
        const sp = A && A.n ? A.at(clamp(1 - (y - p.y) / p.h, 0, 1)) : null;
        if (O.spine && sp && sp[2] > 0.15 && Math.abs(x - (p.mid + sg * (sp[0] * CW + sp[1] * SW) * (p.k / O.reach))) <= 7) return { part: "spine", view: "plume" };
        return { part: "plume", view: "plume" };
      }
      if (inBox(t, 3, 2)) return { part: "edge", view: "plume" };
      if (inBox(f)) return { part: "frame", view: "frame" };
      if (inBox(tm)) return { part: "time", view: "time" };
      if (s && clips && x >= s.x - 22 && x <= s.x + s.w && y >= s.y && y <= s.y + s.h + 16) {
        if (x < s.x) return { part: "scale", view: "set" };
        const i = Math.min(clips.length - 1, Math.floor((x - s.x) / (s.w / clips.length)));
        return { part: "clip", view: "set", index: i, clip: clips[i].id };
      }
      return null;
    }
    /* A part shown lit (see light()): its outline, drawn over everything else. */
    function drawLit() {
      if (!lit) return;
      const c = boxes.crown, p = boxes.plume, s = boxes.set, Aq = shown(), sg = sign(), wd = 1.25 * dpr;
      const ring = (b, l, r2) => { if (!b) return; const x = P(b.x - (l || 0)) - 2 * dpr, y = P(b.y) - 2 * dpr, w = P(b.w + (l || 0) + (r2 || 0)) + 4 * dpr, h = P(b.h) + 4 * dpr, r = 4 * dpr; g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); g.stroke(); };
      g.save(); g.strokeStyle = "rgba(255,255,255,0.78)"; g.lineWidth = wd; g.lineJoin = "round";
      const part = lit.part;
      if (c && part === "crown") { g.beginPath(); g.arc(P(c.cx), P(c.cy), P(c.r) + 1.5 * dpr, 0, TAU); g.stroke(); }
      else if (c && part === "ring") { g.beginPath(); g.arc(P(c.cx), P(c.cy), P(c.r) + 2.5 * dpr, 0, TAU); g.stroke(); g.beginPath(); g.arc(P(c.cx), P(c.cy), P(c.r) + 15.5 * dpr, 0, TAU); g.stroke(); }
      else if (c && (part === "skin" || part === "middle")) {
        const cx = P(c.cx), cy = P(c.cy), k = P(c.r) / O.reach, at = (a, b) => { const w = a * CW + b * SW, t = a * SW - b * CW; return [cx + sg * w * k, cy - t * k]; };
        g.save(); g.beginPath(); g.arc(cx, cy, P(c.r), 0, TAU); g.clip();
        if (part === "skin") { const o = Aq && Aq.n ? Aq.at(Aq.skin ? Aq.skin.L : 0.66) : [0, 0, 1], edge = (h, C) => at(o[0] + C * Math.cos(h * RAD), o[1] + C * Math.sin(h * RAD));
          g.beginPath(); for (let h = SKIN[0]; h <= SKIN[1]; h += 2) { const q = edge(h, SKIN[3]); if (h === SKIN[0]) g.moveTo(q[0], q[1]); else g.lineTo(q[0], q[1]); } for (let h = SKIN[1]; h >= SKIN[0]; h -= 2) { const q = edge(h, SKIN[2]); g.lineTo(q[0], q[1]); } g.closePath(); g.fillStyle = "rgba(255,255,255,0.10)"; g.fill(); g.stroke(); }
        else { const m = Aq && Aq.n ? at(Aq.spine.all[0], Aq.spine.all[1]) : [cx, cy]; g.beginPath(); g.arc(m[0], m[1], 10 * dpr, 0, TAU); g.stroke(); }
        g.restore();
      }
      else if (part === "plume") ring(p);
      else if (part === "scale") ring(p || s, 22, p ? -p.w : -s.w);
      else if (p && part === "spine" && A && A.n) {
        const x0 = P(p.x), y0 = P(p.y), h = P(p.h), mid = P(p.mid), k = P(p.k) / O.reach;
        g.save(); g.beginPath(); g.rect(x0, y0, P(p.w), h); g.clip(); g.strokeStyle = "rgba(255,255,255,0.3)"; g.lineWidth = 11 * dpr; g.lineCap = "round"; g.beginPath(); let on = false;
        for (let l = 0.05; l <= 0.975; l += 0.0125) { const q = A.at(l); if (q[2] < 0.1) { on = false; continue; } const X = mid + sg * (q[0] * CW + q[1] * SW) * k, Y = y0 + (1 - l) * h; if (on) g.lineTo(X, Y); else g.moveTo(X, Y); on = true; }
        g.stroke(); g.restore();
      }
      else if (part === "edge") ring(boxes.tones);
      else if (part === "frame") ring(boxes.frame);
      else if (part === "time") ring(boxes.time);
      else if (s && clips && part === "clip") { const n = clips.length, i = lit.index == null ? clips.indexOf(chosen) : lit.index; if (i >= 0 && i < n) ring({ x: s.x + i * (s.w / n) + 1, y: s.y, w: s.w / n - 2, h: s.h }); else ring(s); }
      else if (part === "readout" && O.readout) { g.beginPath(); g.moveTo(P(10), P(H - 2.5)); g.lineTo(P(W - 10), P(H - 2.5)); g.stroke(); }
      g.restore();
    }

    // ---- pointing
    function where(e) {
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, sg = sign(), z = O.reach / 0.2;
      const c = boxes.crown, p = boxes.plume, f = boxes.frame, s = boxes.set;
      if (c && Math.hypot(x - c.cx, y - c.cy) <= c.r) { const w = sg * (x - c.cx) / c.r * O.reach, t = -(y - c.cy) / c.r * O.reach; return { view: "crown", a: w * CW + t * SW, b: w * SW - t * CW, radius: 0.02 * z }; }
      if (p && x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h) return { view: "plume", L: 1 - (y - p.y) / p.h, warm: sg * (x - p.mid) / p.k * O.reach, radius: 0.02 * z, tall: 0.035 };
      if (f && x >= f.x && x <= f.x + f.w && y >= f.y && y <= f.y + f.h) return { view: "frame", L: 1 - (y - f.y) / f.h, x: (x - f.x) / f.w, tall: 0.035, wide: 0.025 };
      const tm = boxes.time;
      if (tm && x >= tm.x && x <= tm.x + tm.w && y >= tm.y && y <= tm.y + tm.h) return { view: "time", L: 1 - (y - tm.y) / tm.h, t: (x - tm.x) / tm.w };
      if (s && clips && x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h + 16) { const cw = s.w / clips.length, i = Math.min(clips.length - 1, Math.floor((x - s.x) / cw)); return { view: "set", clip: clips[i].id, index: i, L: clamp(1 - (y - s.y) / s.h, 0, 1), warm: sg * (x - (s.x + (i + 0.5) * cw)) / ((cw - 6) / 2) * O.reach * SETZ }; }
      return null;
    }
    /* Pointing shows what is pointed at ("pick"). Dragging the crown or the plume asks for the picture to be pushed that
       way ("push": how far, in the scope's own units, since the drag began), if somebody listens for it. */
    let drag = null;
    const pushable = () => (listeners.push || []).length > 0;
    function onMove(e) {
      if (drag) {
        const r = cv.getBoundingClientRect(), dx = e.clientX - r.left - drag.x, dy = e.clientY - r.top - drag.y, sg = sign();
        if (drag.view === "crown") { const c = boxes.crown, w = sg * dx / c.r * O.reach, t = -dy / c.r * O.reach; emit("push", { view: "crown", warm: w, magenta: t, a: w * CW + t * SW, b: w * SW - t * CW, from: drag.pick, done: false }); }
        else { const p = boxes.plume; emit("push", { view: "plume", warm: sg * dx / p.k * O.reach, light: -dy / p.h, from: drag.pick, done: false }); }
        return;
      }
      hover = where(e); cv.style.cursor = hover && hover.view === "set" ? "pointer" : hover && pushable() && (hover.view === "crown" || hover.view === "plume") ? "grab" : ""; emit("pick", hover); ask();
      if (listeners.point) { const r = cv.getBoundingClientRect(), pt = partAt(e.clientX - r.left, e.clientY - r.top), key = pt ? pt.part + ":" + (pt.index == null ? "" : pt.index) : ""; if (key !== onPart) { onPart = key; emit("point", pt); } }
    }
    function onLeave() { if (onPart) { onPart = null; emit("point", null); } if (drag || !hover) return; hover = null; emit("pick", null); ask(); }
    function onDown(e) { const pk = where(e); if (!pk || !pushable() || (pk.view !== "crown" && pk.view !== "plume") || (e.button != null && e.button !== 0)) return; const r = cv.getBoundingClientRect(); drag = { view: pk.view, x: e.clientX - r.left, y: e.clientY - r.top, pick: pk }; try { cv.setPointerCapture(e.pointerId); } catch (err) { /* no capture */ } cv.style.cursor = "grabbing"; hover = null; emit("pick", null); e.preventDefault(); ask(); }
    function onUp(e) { if (!drag) return; const d = drag; drag = null; try { cv.releasePointerCapture(e.pointerId); } catch (err) { /* none held */ } cv.style.cursor = ""; emit("push", { view: d.view, done: true, from: d.pick }); }
    function onClick(e) { const pk = where(e); if (pk && pk.view === "set") emit("select", pk.clip); else if (pk) emit("press", pk); }
    cv.addEventListener("pointermove", onMove); cv.addEventListener("pointerleave", onLeave); cv.addEventListener("click", onClick); cv.addEventListener("pointerdown", onDown); cv.addEventListener("pointerup", onUp); cv.addEventListener("pointercancel", onUp);
    function emit(name, v) { for (const fn of listeners[name] || []) { try { fn(v); } catch (err) { console.error(err); } } }
    function label() { const r = api.reading(); cv.setAttribute("aria-label", r ? "Scope. " + r.text : "Scope"); }
    function redo() { fill(); develop(); ghost(); ask(); }

    const ro = G.ResizeObserver ? new ResizeObserver(() => api.resize()) : null;
    if (ro) ro.observe(el);

    const api = {
      /* Measure a picture and draw it. Takes what analyze() takes, or what analyze() returned.
         opt.time (0 to 1, how far through its clip the picture is) also writes it into the "time" view. */
      update(src, opt) {
        if (gone) return api;
        A = src && src.L && src.spine ? src : analyze(src, Object.assign({ samples: O.samples }, opt || {}));
        if (opt && opt.time != null) remember(A, opt.time);
        if (A && A.n && !clips) { fill(); develop(); label(); }
        ask(); return api;
      },
      /* A picture to hold the others against: its outline and its spine stay on the scope. null takes it away. */
      setReference(src, opt) { R = !src ? null : src.L && src.spine ? src : analyze(src, Object.assign({ samples: Math.min(O.samples, 48000) }, opt || {})); ghost(); label(); ask(); return api; },
      /* Several clips side by side, each as its own plume: [{ id, label, picture }] (picture: anything update() takes).
         `selected` is the id of the clip the crown and the numbers show (none: all of them together). null goes back to one picture. */
      setClips(list, selected) {
        if (!list || !list.length) { clips = null; chosen = null; union = null; }
        else {
          const old = clips || [];
          clips = list.map((c) => { const was = old.find((o) => o.id === c.id && o.src === c.picture); return was || { id: c.id, label: c.label, src: c.picture, A: c.picture && c.picture.L && c.picture.spine ? c.picture : analyze(c.picture, { samples: Math.min(O.samples, 30000) }), f: null }; });
          clips.forEach((c, i) => { c.label = list[i].label; });
          chosen = clips.find((c) => c.id === selected) || null; union = null;
        }
        layout(); held = {}; redo(); label(); return api;
      },
      /* Show where a color of the picture lies: [r, g, b] as the screen shows it, 0 to 1 (0 to 255 with `of255`), and how far across the picture it is. null takes it away. */
      probe(rgb, x, of255) { if (!rgb) probe = null; else { const s = of255 ? 1 / 255 : 1, o = toLab(eotf(clamp(rgb[0] * s, 0, 1)), eotf(clamp(rgb[1] * s, 0, 1)), eotf(clamp(rgb[2] * s, 0, 1)), [0, 0, 0]); probe = { L: o[0], a: o[1], b: o[2], x: x == null ? null : x }; } ask(); return api; },
      /* How much of the film has been drawn into the "time" view so far, 0 to 1. */
      timeDrawn() { let n = 0; for (let i = 0; i < TC; i++) n += past.has[i]; return n / TC; },
      /* Forget the film so far (the "time" view). */
      clearTime() { past.has.fill(0); past.now = -1; past.col = null; past.any = false; past.stale = true; ask(); return api; },
      set(name, value) { if (typeof name === "object") Object.assign(O, name); else O[name] = value; held = {}; layout(); redo(); return api; },
      get(name) { return O[name]; },
      reading() { return reading(shown(), R); },
      /* Which parts of the picture a pick covers: { mask (one byte per sample), cols, rows } (see covers()). */
      cover(pick) { const Aq = shown(); return Aq && Aq.n ? { mask: covers(Aq, pick), cols: Aq.cols, rows: Aq.rows } : null; },
      analysis() { return shown(); },
      on(name, fn) { (listeners[name] = listeners[name] || []).push(fn); return api; },
      /* Show one part lit, by its name (as "point" gives them): light("ring"), light("clip", 2), light(null). For a guide. */
      light(part, index) { const next = part ? { part, index: index == null ? null : index } : null; if ((lit ? lit.part + ":" + lit.index : "") !== (next ? next.part + ":" + next.index : "")) { lit = next; ask(); } return api; },
      /* The part at a place of the page (clientX, clientY), as "point" gives it. */
      partAt(cx, cy) { const r = cv.getBoundingClientRect(); return partAt(cx - r.left, cy - r.top); },
      resize() { if (gone) return api; style(); layout(); held = {}; redo(); return api; },
      destroy() { gone = true; if (raf) cancelAnimationFrame(raf); if (ro) ro.disconnect(); cv.removeEventListener("pointermove", onMove); cv.removeEventListener("pointerleave", onLeave); cv.removeEventListener("click", onClick); cv.removeEventListener("pointerdown", onDown); cv.removeEventListener("pointerup", onUp); cv.removeEventListener("pointercancel", onUp); cv.remove(); },
      canvas: cv,
    };
    api.resize();
    return api;
  }

  /* Which samples of a measured picture a pick on the scope covers: one byte per sample. The samples of a picture lie
     on a grid of `cols` by `rows` (row after row), so the bytes are also a small mask of the picture. */
  function covers(A, pick) {
    const n = A.n, out = new Uint8Array(n);
    if (!pick) return out;
    if (pick.view === "crown") { const r2 = pick.radius * pick.radius; for (let i = 0; i < n; i++) { const da = A.a[i] - pick.a, db = A.b[i] - pick.b; if (da * da + db * db <= r2) out[i] = 1; } }
    else if (pick.view === "plume") { for (let i = 0; i < n; i++) { const w = A.a[i] * CW + A.b[i] * SW; if (Math.abs(w - pick.warm) <= pick.radius && Math.abs(A.L[i] - pick.L) <= pick.tall) out[i] = 1; } }
    else if (pick.view === "frame") { for (let i = 0; i < n; i++) if (Math.abs(A.x[i] - pick.x) <= pick.wide && Math.abs(A.L[i] - pick.L) <= pick.tall) out[i] = 1; }
    return out;
  }

  G.BlickScope = { create, analyze, reading, read: reading, covers, version: VERSION, lab: (r, g, b) => toLab(eotf(r), eotf(g), eotf(b), [0, 0, 0]), stops: stopsOf, hueName, WARM_HUE: 70, SKIN };
})(typeof globalThis !== "undefined" ? globalThis : this);
