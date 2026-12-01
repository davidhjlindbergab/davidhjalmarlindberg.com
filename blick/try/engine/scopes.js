/* Blick: the scopes beside Blick Scope, and the dock they stand in.

   Blick Scope (blick-scope.js) is the instrument of its own. These are the ones every colorist knows, drawn the same
   way in Prepare and in Grade, from the same picture the Blick Scope is given:

     Waveform    the levels of red, green and blue from left to right across the picture, laid over each other
     Parade      the same three, side by side
     Vector      a vectorscope: hue round the circle, saturation outward, with the six targets and the skin line
     Histogram   how much of the picture is at each level, in red, green and blue
     CIE         where the picture's colors lie in the CIE 1931 diagram, inside the triangle a screen can show
     Numbers     what Blick Scope measures, as numbers: the ends and the middle of the scale in stops, the color of
                 the shade, the middle and the light, the level of color, the colors the picture is built on, skin,
                 and how all of it stands against the reference

   BlickScopes.draw(type, canvas, picture)   picture: { data, width, height } (RGBA bytes) or { samples } ([x, r, g, b]
                                             as the screen shows them, 0 to 1), as Blick Scope takes them
   BlickScopes.numbers(element, reading, o)  the Numbers pane, from BlickScope's reading()
   BlickScopes.dock(element, options)        a whole dock: the chips that choose which scopes are up (any number at
                                             once), the panes, the grip that sets its height. Grade's is made this way;
                                             Prepare's is the same thing written into its own page.

   Everything is worked out on the processor with a 2D canvas, as Blick Scope is. (c) David HJ Lindberg AB. */
(function (G) {
  "use strict";
  const D = G.document, TAU = Math.PI * 2, RAD = Math.PI / 180;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const NAMES = { blick: "Blick Scope", wave: "Waveform", parade: "Parade", vector: "Vector", hist: "Histogram", cie: "CIE", numbers: "Numbers" };
  const TIPS = {
    blick: "Blick Scope: the picture's colors round the crown, and where they sit in the light up the plume, in the picture's own colors",
    wave: "Waveform: the levels of red, green and blue from left to right across the picture",
    parade: "Parade: red, green and blue side by side, each from left to right across the picture",
    vector: "Vectorscope: hue round the circle and saturation outward, with the six targets and the line skin lies on",
    hist: "Histogram: how much of the picture is at each level, in red, green and blue",
    cie: "CIE 1931: where the picture's colors lie, inside the triangle a screen can show",
    numbers: "What Blick Scope measures, as numbers",
  };
  const ORDER = ["blick", "wave", "parade", "vector", "hist", "cie", "numbers"];
  const TRACE = [[255, 84, 70], [78, 226, 104], [92, 140, 255]];
  const FONT = "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Inter', 'Helvetica Neue', Helvetica, Arial, sans-serif";
  const GROUND = 13;   // the well the scopes stand in (#0d0d0d)

  /* a picture, gone through sample by sample: f(x, r, g, b) with x across the picture and the colors as shown, 0 to 1 */
  function each(pic, f, budget) {
    if (!pic) return 0;
    if (pic.samples) { const s = pic.samples, n = s.length >> 2, hop = Math.max(1, Math.ceil(n / (budget || 1e9))); for (let i = 0; i < n; i += hop) { const q = i * 4; f(s[q], s[q + 1], s[q + 2], s[q + 3]); } return Math.ceil(n / hop); }
    const d = pic.data, w = pic.width, h = pic.height; if (!d || !w || !h) return 0;
    const fl = d instanceof Float32Array, k = fl ? 1 : 1 / 255, n = w * h, hop = Math.max(1, Math.floor(Math.sqrt(n / (budget || 1e9))));
    let m = 0;
    for (let y = 0; y < h; y += hop) for (let x = 0; x < w; x += hop) { const q = (y * w + x) * 4; f((x + 0.5) / w, d[q] * k, d[q + 1] * k, d[q + 2] * k); m++; }
    return m;
  }
  function fit(cv) {
    const dpr = Math.min(3, G.devicePixelRatio || 1), W = Math.round(cv.clientWidth * dpr), H = Math.round(cv.clientHeight * dpr);
    if (W < 16 || H < 16) return null;
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const st = cv._bs || (cv._bs = {});
    if (!st.ctx) st.ctx = cv.getContext("2d", { alpha: false });
    if (!st.img || st.img.width !== W || st.img.height !== H) { st.img = st.ctx.createImageData(W, H); st.acc = null; }
    return { ctx: st.ctx, img: st.img, st, W, H, dpr };
  }
  /* k: how far in the scope is shown. What is drawn on the scales is drawn through that enlargement, so widths and
     letters are divided by it and stay as fine as they are at rest. */
  const label = (ctx, dpr, size, k) => { ctx.font = "400 " + (Math.round((size || 10) * dpr) / (k || 1)) + "px " + FONT; ctx.textBaseline = "middle"; ctx.lineWidth = Math.max(1, Math.round(dpr)) / (k || 1); };
  /* The trace is laid on the canvas, and the scales over it. Zoomed in, the trace is the same picture enlarged round
     the place that is looked at, and the scales are drawn anew at that size. view: { k, x, y }, the enlargement and
     where the window's corner lies in the enlarged scope, in the page's pixels. */
  function show(f, view, scales) {
    const { ctx, img, st, W, H, dpr } = f, k = view && view.k > 1.001 ? view.k : 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (k === 1) { ctx.putImageData(img, 0, 0); scales(1); return; }
    const off = st.off || (st.off = D.createElement("canvas")); if (off.width !== W || off.height !== H) { off.width = W; off.height = H; }
    off.getContext("2d").putImageData(img, 0, 0);
    const ox = view.x * dpr, oy = view.y * dpr;
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    ctx.drawImage(off, ox / k, oy / k, W / k, H / k, 0, 0, W, H);
    ctx.save(); ctx.setTransform(k, 0, 0, k, -ox, -oy); scales(k); ctx.restore();
  }
  const hline = (ctx, x0, x1, y, a) => { ctx.strokeStyle = "rgba(255,255,255," + a + ")"; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); };

  // ---------------------------------------------------------------------------------------------- waveform, parade
  function wave(cv, pic, parade, view) {
    const f = fit(cv); if (!f) return;
    const { ctx, img, st, W, H, dpr } = f, x0 = Math.round(26 * dpr), y0 = Math.round(7 * dpr), ph = H - 2 * y0, pw = W - x0 - Math.round(5 * dpr);
    if (!st.acc || st.acc.length !== W * H * 3) st.acc = new Uint32Array(W * H * 3);
    const acc = st.acc; acc.fill(0);
    const gap = parade ? Math.max(2, Math.round(pw * 0.02)) : 0, sw = parade ? Math.floor((pw - 2 * gap) / 3) : pw;
    /* a sample fills the width of its own column of the picture and, where the levels come in 256 steps, the height
       of its own step: a scope wider or taller than the picture it is given is a trace, not rows of dots */
    const cols = pic && pic.width ? pic.width : pic && pic.samples ? Math.max(64, Math.round(Math.sqrt((pic.samples.length >> 2) * 1.78))) : 336;
    const sx = clamp(Math.round(sw / cols), 1, 12), sy = pic && pic.data && !(pic.data instanceof Float32Array) ? clamp(Math.round(ph / 256), 1, 6) : 1;
    let n = 0;
    each(pic, (x, r, g, b) => {
      n++;
      const cx = clamp(((x * sw) | 0) - (sx >> 1), 0, sw - sx);
      for (let c = 0; c < 3; c++) {
        const v = c === 0 ? r : c === 1 ? g : b, y = clamp(y0 + Math.round((1 - clamp(v, 0, 1)) * (ph - 1)) - (sy >> 1), y0, y0 + ph - sy), at = x0 + (parade ? c * (sw + gap) : 0) + cx;
        for (let j = 0; j < sy; j++) { let q = ((y + j) * W + at) * 3 + c; for (let i = 0; i < sx; i++, q += 3) acc[q]++; }
      }
    }, 160000);
    const d = img.data, gain = n ? ((parade ? 4 : 2.2) * sw * ph) / (n * 22 * sx * sy) : 1;
    for (let k = 0, q = 0, e = W * H; k < e; k++, q += 4) {
      const a = acc[k * 3], b = acc[k * 3 + 1], c = acc[k * 3 + 2];
      if (!(a | b | c)) { d[q] = d[q + 1] = d[q + 2] = GROUND; d[q + 3] = 255; continue; }
      const ta = 1 - Math.exp(-a * gain), tb = 1 - Math.exp(-b * gain), tc = 1 - Math.exp(-c * gain);
      d[q] = Math.min(255, GROUND + TRACE[0][0] * ta + TRACE[1][0] * tb + TRACE[2][0] * tc); d[q + 1] = Math.min(255, GROUND + TRACE[0][1] * ta + TRACE[1][1] * tb + TRACE[2][1] * tc); d[q + 2] = Math.min(255, GROUND + TRACE[0][2] * ta + TRACE[1][2] * tb + TRACE[2][2] * tc); d[q + 3] = 255;
    }
    show(f, view, (k) => {
      label(ctx, dpr, 10, k);
      for (let i = 0; i <= 4; i++) { const y = y0 + Math.round((1 - i / 4) * (ph - 1)) + 0.5; hline(ctx, x0, x0 + pw, y, i === 0 || i === 4 ? 0.16 : 0.07); ctx.fillStyle = "#8a8a8a"; ctx.textAlign = "right"; ctx.fillText(String(i * 25), x0 - 6 * dpr / k, y); }
      /* zoomed in there is room for the tenths between */
      if (k >= 2.5) for (let i = 1; i < 20; i++) { if (i % 5 === 0) continue; const y = y0 + Math.round((1 - i / 20) * (ph - 1)) + 0.5; hline(ctx, x0, x0 + pw, y, 0.04); ctx.fillStyle = "#6a6a6a"; ctx.fillText(String(i * 5), x0 - 6 * dpr / k, y); }
    });
  }

  // ---------------------------------------------------------------------------------------------- vectorscope
  /* Rec.709 color difference, on the values the screen shows */
  const cb = (r, g, b) => -0.1146 * r - 0.3854 * g + 0.5 * b, cr = (r, g, b) => 0.5 * r - 0.4542 * g - 0.0458 * b;
  const TARGETS = [["R", 1, 0, 0], ["Mg", 1, 0, 1], ["B", 0, 0, 1], ["Cy", 0, 1, 1], ["G", 0, 1, 0], ["Yl", 1, 1, 0]];
  function vector(cv, pic, view) {
    const f = fit(cv); if (!f) return;
    const { ctx, img, st, W, H, dpr } = f, R = Math.min(W, H) / 2 - Math.round(13 * dpr), cx = W / 2, cy = H / 2, k = R / 0.5;
    if (!st.acc || st.acc.length !== W * H * 4) st.acc = new Float32Array(W * H * 4);
    const acc = st.acc; acc.fill(0);
    let n = 0;
    each(pic, (x, r, g, b) => {
      n++;
      const px = Math.round(cx + cb(r, g, b) * k), py = Math.round(cy - cr(r, g, b) * k);
      if (px < 0 || py < 0 || px >= W || py >= H) return;
      const q = (py * W + px) * 4, m = Math.max(r, g, b, 1e-3), s = 0.55 + 0.45 / m;   // each mark in its own color, lifted so dark colors show
      acc[q] += Math.min(1, r * s); acc[q + 1] += Math.min(1, g * s); acc[q + 2] += Math.min(1, b * s); acc[q + 3]++;
    }, 160000);
    const d = img.data, gain = n ? (R * R * 3.2) / (n * 20) : 1;
    for (let p = 0, q = 0, e = W * H; p < e; p++, q += 4) {
      const c = acc[q + 3];
      if (!c) { d[q] = d[q + 1] = d[q + 2] = GROUND; d[q + 3] = 255; continue; }
      const t = (1 - Math.exp(-c * gain)) * 255 / c;
      d[q] = Math.min(255, GROUND + acc[q] * t); d[q + 1] = Math.min(255, GROUND + acc[q + 1] * t); d[q + 2] = Math.min(255, GROUND + acc[q + 2] * t); d[q + 3] = 255;
    }
    show(f, view, (zk) => {
    label(ctx, dpr, 9.5, zk);
    for (const s of [0.25, 0.5, 0.75, 1]) { ctx.strokeStyle = "rgba(255,255,255," + (s === 1 ? 0.2 : 0.07) + ")"; ctx.beginPath(); ctx.arc(cx, cy, R * s, 0, TAU); ctx.stroke(); }
    hline(ctx, cx - R, cx + R, Math.round(cy) + 0.5, 0.07); ctx.beginPath(); ctx.moveTo(Math.round(cx) + 0.5, cy - R); ctx.lineTo(Math.round(cx) + 0.5, cy + R); ctx.stroke();
    /* the line skin lies on, whoever's skin it is */
    { const a = 123 * RAD; ctx.strokeStyle = "rgba(255,255,255,0.34)"; ctx.setLineDash([3 * dpr / zk, 3 * dpr / zk]); ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * R, cy - Math.sin(a) * R); ctx.stroke(); ctx.setLineDash([]); }
    /* the six colors of the bars at three quarters, each a small box in its own color */
    ctx.textAlign = "center";
    for (const t of TARGETS) {
      const x = cx + cb(t[1] * 0.75, t[2] * 0.75, t[3] * 0.75) * k, y = cy - cr(t[1] * 0.75, t[2] * 0.75, t[3] * 0.75) * k, s = 4 * dpr / zk, col = "rgb(" + (90 + 165 * t[1]) + "," + (90 + 165 * t[2]) + "," + (90 + 165 * t[3]) + ")";
      ctx.strokeStyle = col; ctx.strokeRect(Math.round(x - s) + 0.5, Math.round(y - s) + 0.5, 2 * s, 2 * s);
      const ux = (x - cx) / Math.hypot(x - cx, y - cy), uy = (y - cy) / Math.hypot(x - cx, y - cy); ctx.fillStyle = col; ctx.fillText(t[0], x + ux * 13 * dpr / zk, y + uy * 13 * dpr / zk);
    }
    });
  }

  // ---------------------------------------------------------------------------------------------- histogram
  function hist(cv, pic, view) {
    const f = fit(cv); if (!f) return;
    const { ctx, st, W, H, dpr } = f, x0 = Math.round(8 * dpr), y0 = Math.round(8 * dpr), pw = W - 2 * x0, ph = H - y0 - Math.round(18 * dpr);
    const bins = st.bins || (st.bins = [new Float32Array(256), new Float32Array(256), new Float32Array(256), new Float32Array(256)]);
    for (const b of bins) b.fill(0);
    let n = 0;
    each(pic, (x, r, g, b) => { n++; bins[0][clamp((r * 255 + 0.5) | 0, 0, 255)]++; bins[1][clamp((g * 255 + 0.5) | 0, 0, 255)]++; bins[2][clamp((b * 255 + 0.5) | 0, 0, 255)]++; bins[3][clamp(((0.2126 * r + 0.7152 * g + 0.0722 * b) * 255 + 0.5) | 0, 0, 255)]++; }, 200000);
    const zk = view && view.k > 1.001 ? view.k : 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = "rgb(" + GROUND + "," + GROUND + "," + GROUND + ")"; ctx.fillRect(0, 0, W, H);
    if (zk > 1) ctx.setTransform(zk, 0, 0, zk, -view.x * dpr, -view.y * dpr);
    label(ctx, dpr, 10, zk);
    for (let i = 0; i <= 4; i++) { const x = x0 + Math.round((i / 4) * pw) + 0.5; ctx.strokeStyle = "rgba(255,255,255," + (i === 0 || i === 4 ? 0.16 : 0.07) + ")"; ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y0 + ph); ctx.stroke(); ctx.fillStyle = "#8a8a8a"; ctx.textAlign = i === 0 ? "left" : i === 4 ? "right" : "center"; ctx.fillText(String(i * 25), x, y0 + ph + 10 * dpr / zk); }
    if (!n) { ctx.setTransform(1, 0, 0, 1, 0, 0); return; }
    /* the height is the square root of the count, against the tallest level that is not an end of the scale: a clipped
       end is allowed to run off the top, and says so by doing it */
    let top = 1; for (let c = 0; c < 3; c++) for (let i = 2; i < 254; i++) top = Math.max(top, bins[c][i]);
    const yOf = (v) => y0 + ph - Math.min(1.04, Math.sqrt(v / top)) * (ph - 1);
    ctx.save(); ctx.beginPath(); ctx.rect(x0, y0 - 2 * dpr, pw, ph + 2 * dpr); ctx.clip(); ctx.globalCompositeOperation = "lighter";
    for (let c = 0; c < 3; c++) {
      ctx.beginPath(); ctx.moveTo(x0, y0 + ph);
      for (let i = 0; i < 256; i++) ctx.lineTo(x0 + ((i + 0.5) / 256) * pw, yOf(bins[c][i]));
      ctx.lineTo(x0 + pw, y0 + ph); ctx.closePath();
      ctx.fillStyle = "rgba(" + TRACE[c][0] + "," + TRACE[c][1] + "," + TRACE[c][2] + ",0.62)"; ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
    ctx.beginPath(); for (let i = 0; i < 256; i++) { const x = x0 + ((i + 0.5) / 256) * pw, y = yOf(bins[3][i]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
    ctx.strokeStyle = "rgba(255,255,255,0.75)"; ctx.lineWidth = Math.max(1, dpr) / zk; ctx.lineJoin = "round"; ctx.stroke();
    ctx.restore(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  // ---------------------------------------------------------------------------------------------- CIE 1931
  /* the edge of what an eye can see, 380 to 700 nm in tens (CIE 1931, the 2 degree observer) */
  const LOCUS = [0.1741, 0.005, 0.1738, 0.0049, 0.1733, 0.0048, 0.1726, 0.0048, 0.1714, 0.0051, 0.1689, 0.0069, 0.1644, 0.0109, 0.1566, 0.0177, 0.144, 0.0297, 0.1241, 0.0578, 0.0913, 0.1327, 0.0454, 0.295, 0.0082, 0.5384, 0.0139, 0.7502, 0.0743, 0.8338, 0.1547, 0.8059, 0.2296, 0.7543, 0.3016, 0.6923, 0.3731, 0.6245, 0.4441, 0.5547, 0.5125, 0.4866, 0.5752, 0.4242, 0.627, 0.3725, 0.6658, 0.334, 0.6915, 0.3083, 0.7079, 0.292, 0.719, 0.2809, 0.726, 0.274, 0.73, 0.27, 0.732, 0.268, 0.7334, 0.2666, 0.7344, 0.2656, 0.7347, 0.2653];
  const LIN = new Float32Array(1025); for (let i = 0; i <= 1024; i++) { const c = i / 1024; LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  const lin = (c) => LIN[c <= 0 ? 0 : c >= 1 ? 1024 : (c * 1024 + 0.5) | 0];
  function cie(cv, pic, view) {
    const f = fit(cv); if (!f) return;
    const { ctx, img, st, W, H, dpr } = f, pad = Math.round(10 * dpr), s = Math.min((W - 2 * pad) / 0.8, (H - 2 * pad) / 0.9), ox = (W - 0.8 * s) / 2, oy = (H + 0.9 * s) / 2;
    const X = (x) => ox + x * s, Y = (y) => oy - y * s;
    if (!st.acc || st.acc.length !== W * H * 4) st.acc = new Float32Array(W * H * 4);
    const acc = st.acc; acc.fill(0);
    let n = 0;
    each(pic, (x, r, g, b) => {
      const R = lin(r), Gn = lin(g), B = lin(b), Xv = 0.4124 * R + 0.3576 * Gn + 0.1805 * B, Yv = 0.2126 * R + 0.7152 * Gn + 0.0722 * B, Zv = 0.0193 * R + 0.1192 * Gn + 0.9505 * B, sum = Xv + Yv + Zv;
      if (sum < 0.012) return;   // too dark to have a color worth placing
      n++;
      const px = Math.round(X(Xv / sum)), py = Math.round(Y(Yv / sum)); if (px < 0 || py < 0 || px >= W || py >= H) return;
      const q = (py * W + px) * 4, m = Math.max(r, g, b, 1e-3), k = 0.55 + 0.45 / m;
      acc[q] += Math.min(1, r * k); acc[q + 1] += Math.min(1, g * k); acc[q + 2] += Math.min(1, b * k); acc[q + 3]++;
    }, 160000);
    const d = img.data, gain = n ? (s * s * 0.11 * 3.2) / (n * 20) : 1;
    for (let p = 0, q = 0, e = W * H; p < e; p++, q += 4) {
      const c = acc[q + 3];
      if (!c) { d[q] = d[q + 1] = d[q + 2] = GROUND; d[q + 3] = 255; continue; }
      const t = (1 - Math.exp(-c * gain)) * 255 / c;
      d[q] = Math.min(255, GROUND + acc[q] * t); d[q + 1] = Math.min(255, GROUND + acc[q + 1] * t); d[q + 2] = Math.min(255, GROUND + acc[q + 2] * t); d[q + 3] = 255;
    }
    show(f, view, (zk) => {
    label(ctx, dpr, 9.5, zk); ctx.lineJoin = "round";
    ctx.beginPath(); for (let i = 0; i < LOCUS.length; i += 2) { if (i) ctx.lineTo(X(LOCUS[i]), Y(LOCUS[i + 1])); else ctx.moveTo(X(LOCUS[i]), Y(LOCUS[i + 1])); } ctx.closePath();
    ctx.strokeStyle = "rgba(255,255,255,0.2)"; ctx.stroke();
    /* what a screen can show (Rec.709, the same primaries as sRGB), and its white */
    ctx.beginPath(); ctx.moveTo(X(0.64), Y(0.33)); ctx.lineTo(X(0.3), Y(0.6)); ctx.lineTo(X(0.15), Y(0.06)); ctx.closePath(); ctx.strokeStyle = "rgba(255,255,255,0.42)"; ctx.stroke();
    { const x = Math.round(X(0.3127)) + 0.5, y = Math.round(Y(0.329)) + 0.5, a = 4 * dpr / zk; ctx.strokeStyle = "rgba(255,255,255,0.6)"; ctx.beginPath(); ctx.moveTo(x - a, y); ctx.lineTo(x + a, y); ctx.moveTo(x, y - a); ctx.lineTo(x, y + a); ctx.stroke(); }
    ctx.fillStyle = "#8a8a8a"; ctx.textAlign = "left"; ctx.fillText("Rec.709", X(0.64) - 46 * dpr / zk, Y(0.33) + 12 * dpr / zk);
    for (const w of [[460, 4], [480, 5], [500, 6], [520, 7], [540, 8], [560, 9], [580, 10], [600, 11], [620, 12]]) { const i = (w[0] - 380) / 10 * 2, x = X(LOCUS[i]), y = Y(LOCUS[i + 1]), ux = x - X(0.3127), uy = y - Y(0.329), l = Math.hypot(ux, uy); if (l < 1) continue; ctx.fillStyle = "rgba(255,255,255,0.36)"; ctx.textAlign = "center"; const tx = x + (ux / l) * 11 * dpr / zk, ty = y + (uy / l) * 9 * dpr / zk; if (tx > 8 * dpr && tx < W - 8 * dpr && ty > 6 * dpr && ty < H - 6 * dpr) ctx.fillText(String(w[0]), tx, ty); }
    });
  }

  function draw(type, cv, pic, view) {
    if (!cv || !cv.clientWidth) return;
    if (type === "wave") wave(cv, pic, false, view); else if (type === "parade") wave(cv, pic, true, view); else if (type === "vector") vector(cv, pic, view); else if (type === "hist") hist(cv, pic, view); else if (type === "cie") cie(cv, pic, view);
  }

  // ---------------------------------------------------------------------------------------------- zoom
  /* Any scope can be looked into. A pinch, or Cmd and a scroll, zooms in where the pointer is; a scroll then moves
     round in it (and so does a drag, where dragging does nothing else); two clicks, or a press on the small number
     that says how far in it is, shows all of it again.

     zoom(pane, o) -> { view(), reset(), fit() }
       o.redraw(view)  the scope is drawn anew for the view { k, x, y } (the scopes of this file: the trace enlarged,
                       the scales drawn fine at that size)
       o.box           an element inside the pane that is made larger instead, and whatever draws into it draws itself
                       again at that size (Blick Scope: every mark and number as sharp as at rest, more of the picture's
                       samples told apart). While the fingers move, what is there is enlarged; it is drawn anew when
                       they rest. How far in it goes is held to what a canvas of that size can carry.
       o.drag          dragging moves round in it */
  function zoom(pane, o) {
    o = o || {};
    const Z = { k: 1, x: 0, y: 0 }, box = o.box || null;
    let kc = 1, t = 0, raf = 0, drag = null;
    const chip = D.createElement("button"); chip.type = "button"; chip.className = "scope-zoomchip"; chip.hidden = true; chip.title = "How far in the scope is shown. Press to see all of it again";
    pane.append(chip); pane.classList.add("zoomable"); if (box) box.style.transformOrigin = "0 0";
    const max = () => { if (!box) return o.max || 8; const w = pane.clientWidth, h = pane.clientHeight, dpr = Math.min(3, G.devicePixelRatio || 1); return clamp(Math.min(o.max || 4, Math.sqrt(9e6 / Math.max(1, w * h * dpr * dpr)), 8000 / Math.max(1, Math.max(w, h) * dpr)), 1.5, 4); };
    function lim() { const w = pane.clientWidth, h = pane.clientHeight; Z.k = clamp(Z.k, 1, max()); if (Z.k < 1.03) { Z.k = 1; Z.x = Z.y = 0; } Z.x = clamp(Z.x, 0, (Z.k - 1) * w); Z.y = clamp(Z.y, 0, (Z.k - 1) * h); }
    function paint(commit) {
      lim();
      chip.hidden = Z.k === 1; if (!chip.hidden) { const tx = Math.round(Z.k * 100) + "%"; if (chip.textContent !== tx) chip.textContent = tx; }
      pane.classList.toggle("zoomed", Z.k > 1);
      if (box) {
        const was = kc;
        if (commit) { kc = Z.k; box.style.width = kc * 100 + "%"; box.style.height = kc * 100 + "%"; }
        box.style.transform = Z.k === 1 && kc === 1 ? "" : "translate(" + -Z.x.toFixed(2) + "px," + -Z.y.toFixed(2) + "px)" + (Math.abs(Z.k - kc) > 1e-4 ? " scale(" + (Z.k / kc).toFixed(5) + ")" : "");
        if (commit && was !== kc && o.redraw) o.redraw(Z);
      } else if (o.redraw && !raf) raf = G.requestAnimationFrame(() => { raf = 0; o.redraw(Z); });
    }
    const settle = () => { clearTimeout(t); if (box) t = setTimeout(() => paint(true), 170); };
    function at(cx, cy, k) { const r = pane.getBoundingClientRect(), px = cx - r.left, py = cy - r.top, k0 = Z.k; Z.k = clamp(k, 1, max()); Z.x = (Z.x + px) * Z.k / k0 - px; Z.y = (Z.y + py) * Z.k / k0 - py; paint(false); settle(); }
    pane.addEventListener("wheel", (e) => {
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); at(e.clientX, e.clientY, Z.k * Math.exp(-e.deltaY * 0.012)); }
      else if (Z.k > 1) { e.preventDefault(); const side = e.shiftKey && !e.deltaX; Z.x += side ? e.deltaY : e.deltaX; if (!side) Z.y += e.deltaY; paint(false); }
    }, { passive: false });
    const reset = () => { if (Z.k === 1 && kc === 1) return; Z.k = 1; Z.x = Z.y = 0; clearTimeout(t); paint(true); };
    pane.addEventListener("dblclick", (e) => { if (Z.k > 1 && !e.target.closest("button")) { e.preventDefault(); reset(); } });
    chip.addEventListener("click", (e) => { reset(); if (e.detail > 0) chip.blur(); });
    chip.addEventListener("pointerdown", (e) => e.stopPropagation());
    if (o.drag) {
      pane.addEventListener("pointerdown", (e) => { if (Z.k === 1 || e.button || e.target.closest("button")) return; drag = { x: e.clientX, y: e.clientY, zx: Z.x, zy: Z.y }; try { pane.setPointerCapture(e.pointerId); } catch (err) { /* no capture */ } pane.classList.add("held"); e.preventDefault(); });
      pane.addEventListener("pointermove", (e) => { if (!drag) return; Z.x = drag.zx - (e.clientX - drag.x); Z.y = drag.zy - (e.clientY - drag.y); paint(false); });
      const up = (e) => { if (!drag) return; drag = null; pane.classList.remove("held"); try { pane.releasePointerCapture(e.pointerId); } catch (err) { /* none held */ } };
      pane.addEventListener("pointerup", up); pane.addEventListener("pointercancel", up);
    }
    if (G.ResizeObserver) new G.ResizeObserver(() => { if (Z.k > 1 || kc > 1) paint(true); }).observe(pane);
    return { view: () => Z, reset, fit: () => { if (Z.k > 1 || kc > 1) paint(true); }, set: (k, x, y) => { Z.k = k; Z.x = x || 0; Z.y = y || 0; clearTimeout(t); paint(true); } };
  }

  // ---------------------------------------------------------------------------------------------- numbers
  const f1 = (v) => (Math.abs(v) < 0.05 ? "0.0" : (v > 0 ? "+" : "−") + Math.abs(v).toFixed(1));
  const pct = (v) => (v < 0.0005 ? "0%" : v < 0.01 ? (v * 100).toFixed(1) + "%" : Math.round(v * 100) + "%");
  /* a cast, in words and as a small patch of its color (drawn far stronger than it is, so it can be seen) */
  function cast(b) {
    if (!b || b.share < 0.01) return { text: "No neutrals", css: "" };
    const m = Math.hypot(b.warm, b.magenta); if (m < 0.5) return { text: "Neutral", css: "#8a8a8a" };
    const word = Math.abs(b.warm) >= Math.abs(b.magenta) ? (b.warm > 0 ? "warm" : "cool") : b.magenta > 0 ? "magenta" : "green";
    /* warm lies at 70 degrees of OKLab's hue, magenta a quarter turn before it */
    const a = b.warm * Math.cos(70 * RAD) + b.magenta * Math.sin(70 * RAD), bb = b.warm * Math.sin(70 * RAD) - b.magenta * Math.cos(70 * RAD), h = Math.atan2(bb, a) / RAD;
    return { text: m.toFixed(1) + " " + word, css: "oklch(0.72 " + Math.min(0.2, 0.045 + m * 0.018).toFixed(3) + " " + ((h + 360) % 360).toFixed(0) + ")" };
  }
  const HUECSS = (h, C, L) => "oklch(" + clamp(L, 0.35, 0.9).toFixed(2) + " " + clamp(C / 100, 0.02, 0.26).toFixed(3) + " " + (((h % 360) + 360) % 360).toFixed(0) + ")";
  function numbers(el, r, o) {
    o = o || {};
    if (!el) return;
    if (!r) { el.textContent = ""; return; }
    const rows = [], row = (k, cells) => rows.push([k, cells]);
    row("Black", [f1(r.black) + " st"]); row("Middle", [f1(r.exposure) + " st"]); row("White", [f1(r.white) + " st"]); row("Range", [r.range.toFixed(1) + " st"]);
    row("Clipped", [pct(r.clipped)]); row("Crushed", [pct(r.crushed)]);
    for (const z of [["Shade", r.balance.shadows], ["Mid", r.balance.mids], ["Light", r.balance.highlights]]) { const c = cast(z[1]); row(z[0], [c.text], c.css); }
    row("Chroma", [r.chroma.toFixed(1)]);
    if (r.skin) row("Skin", [f1(r.skin.stops) + " st" + (r.skin.off < -1 ? ", " + Math.round(-r.skin.off) + "° red" : r.skin.off > 1 ? ", " + Math.round(r.skin.off) + "° yellow" : "")]);
    const frag = D.createDocumentFragment(), dl = D.createElement("dl"); dl.className = "bsn";
    for (const q of rows) { const dt = D.createElement("dt"), dd = D.createElement("dd"); dt.textContent = q[0]; if (q[2]) { const i = D.createElement("i"); i.style.background = q[2]; dd.append(i); } dd.append(q[1][0]); dl.append(dt, dd); }
    frag.append(dl);
    if (r.colors && r.colors.length) {
      const by = []; for (const c of r.colors) { const e = by.find((x) => x.name === c.name); if (e) { e.share += c.share; } else by.push({ name: c.name, share: c.share, hue: c.hue, chroma: c.chroma, L: c.lightness }); }
      by.sort((p, q) => q.share - p.share);
      const pal = D.createElement("div"); pal.className = "bsn-pal"; pal.title = "The colors the picture is built on, and how much of it each is";
      for (const c of by.slice(0, 5)) { if (c.share < 0.02) continue; const s = D.createElement("span"); const i = D.createElement("i"); i.style.background = HUECSS(c.hue, c.chroma, c.L); s.append(i, c.name + " " + Math.round(c.share * 100) + "%"); pal.append(s); }
      if (pal.childNodes.length) frag.append(pal);
    }
    if (r.against) {
      const g = r.against, p = [];
      if (Math.abs(g.exposure) >= 0.1) p.push(Math.abs(g.exposure).toFixed(1) + " st " + (g.exposure > 0 ? "brighter" : "darker"));
      if (Math.abs(g.warm) >= 0.7) p.push(Math.abs(g.warm).toFixed(1) + (g.warm > 0 ? " warmer" : " cooler"));
      if (Math.abs(g.magenta) >= 0.7) p.push(Math.abs(g.magenta).toFixed(1) + (g.magenta > 0 ? " more magenta" : " greener"));
      if (Math.abs(g.chroma) >= 0.05) p.push(Math.round(Math.abs(g.chroma) * 100) + "% " + (g.chroma > 0 ? "more" : "less") + " color");
      const a = D.createElement("p"); a.className = "bsn-vs"; a.textContent = (o.against || "Against the reference") + ": " + (p.length ? p.join(", ") : "the same"); frag.append(a);
    }
    el.replaceChildren(frag);
  }

  // ---------------------------------------------------------------------------------------------- the dock
  /* o: { types, on, height, store: { get(k), set(k, v) }, blick(element) -> BlickScope, changed(state), heightChanged(px) }
     Returns { el, on(), set(list), toggle(type), feed(picture, opt), reference(picture), pane(type), blick, sub(text), opts (element), shown(), show(bool) }. */
  function dock(root, o) {
    o = o || {};
    const types = (o.types || ORDER).filter((t) => NAMES[t]), el = (tag, cls) => { const n = D.createElement(tag); if (cls) n.className = cls; return n; };
    root.classList.add("scope", "bdock");
    const grip = el("div", "scope-grip"); grip.setAttribute("role", "separator"); grip.setAttribute("aria-orientation", "horizontal"); grip.setAttribute("aria-label", "Scope height");
    const head = el("div", "scope-head"), title = el("div", "scope-title"), chips = el("div", "seg sm scope-chips"), sub = el("span", "h-sub"), opts = el("div", "scope-opts"), body = el("div", "scope-body");
    chips.setAttribute("role", "group"); chips.setAttribute("aria-label", "Which scopes are up");
    const fold = el("button", "icon sm scope-fold"); fold.type = "button"; fold.title = "Put the scopes away, or bring them back"; fold.setAttribute("aria-label", "Show the scopes"); fold.setAttribute("aria-pressed", "true");
    fold.innerHTML = '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2.5 4.500 6 8l3.500-3.500" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    title.append(chips, sub); head.append(title, opts); opts.append(fold); root.append(grip, head, body);
    const panes = {}, state = { on: [], shown: true }, st = o.store || { get: () => null, set() {} };
    let scope = null, pic = null, ref = null, reading = null;
    for (const t of types) {
      const b = el("button"); b.type = "button"; b.dataset.scope = t; b.textContent = NAMES[t]; b.title = TIPS[t]; b.setAttribute("aria-pressed", "false"); chips.append(b);
      const p = el("div", "scope-view scope-" + t); p.dataset.pane = t; p.hidden = true;
      if (t === "numbers") { const box = el("div", "bsn-box"); p.append(box); p._box = box; }
      else if (t === "blick") { const zb = el("div", "scope-zbox"); p.append(zb); p._zbox = zb; p._zoom = zoom(p, { box: zb }); }
      else { const c = el("canvas"); c.setAttribute("role", "img"); c.setAttribute("aria-label", NAMES[t]); p.append(c); p._cv = c; p._zoom = zoom(p, { drag: true, redraw: (v) => draw(t, c, pic, v) }); }
      body.append(p); panes[t] = p;
    }
    chips.addEventListener("click", (e) => { const b = e.target.closest("button[data-scope]"); if (!b) return; api.toggle(b.dataset.scope, e.shiftKey || e.metaKey || e.ctrlKey); if (e.detail > 0) b.blur(); });
    fold.addEventListener("click", () => api.show(!state.shown));
    /* the grip: drag for a height, two clicks for the height it takes by itself */
    { let d = null;
      grip.addEventListener("pointerdown", (e) => { if (e.button) return; d = { y: e.clientY, h: body.getBoundingClientRect().height }; grip.setPointerCapture(e.pointerId); root.classList.add("sizing"); e.preventDefault(); });
      grip.addEventListener("pointermove", (e) => { if (!d) return; const h = clamp(d.h + (d.y - e.clientY), 110, Math.max(140, G.innerHeight * 0.6)); root.style.setProperty("--scope-h", Math.round(h) + "px"); root.classList.add("sized"); if (o.heightChanged) o.heightChanged(Math.round(h), true); redraw(); });
      const end = (e) => { if (!d) return; d = null; root.classList.remove("sizing"); try { grip.releasePointerCapture(e.pointerId); } catch (err) { /* none held */ } const h = Math.round(body.getBoundingClientRect().height); st.set("scopeH", h); if (o.heightChanged) o.heightChanged(h, false); };
      grip.addEventListener("pointerup", end); grip.addEventListener("pointercancel", end);
      grip.addEventListener("dblclick", () => { root.style.removeProperty("--scope-h"); root.classList.remove("sized"); st.set("scopeH", null); if (o.heightChanged) o.heightChanged(null, false); redraw(); });
    }
    function redraw() {
      if (!state.shown) return;
      for (const t of state.on) { const p = panes[t]; if (!p || p.hidden) continue; if (p._cv) draw(t, p._cv, pic, p._zoom.view()); }
      if (panes.numbers && !panes.numbers.hidden) numbers(panes.numbers._box, reading, { against: o.against });
    }
    function apply(quiet) {
      for (const t of types) { const on = state.on.includes(t); panes[t].hidden = !on; chips.querySelector('[data-scope="' + t + '"]').setAttribute("aria-pressed", String(on)); }
      root.classList.toggle("folded", !state.shown); body.hidden = !state.shown; fold.setAttribute("aria-pressed", String(state.shown)); fold.setAttribute("aria-label", state.shown ? "Put the scopes away" : "Show the scopes");
      root.dataset.n = String(state.on.length);
      if (state.on.includes("blick") && !scope && o.blick && state.shown) { scope = o.blick(panes.blick._zbox); api.blick = scope; if (scope && ref) scope.setReference(ref); }
      if (!quiet) { st.set("scopes", state.on.slice()); st.set("scopeUp", state.shown); }
      if (o.changed) o.changed({ on: state.on.slice(), shown: state.shown });
      G.requestAnimationFrame(() => { if (scope && state.on.includes("blick") && state.shown) { scope.resize(); if (pic) feedBlick(); } redraw(); });
    }
    let last = null;
    function feedBlick() { if (!scope || !pic) return; scope.update(pic, last || undefined); reading = scope.reading(); }
    const api = {
      el: root, opts, blick: null,
      on: () => state.on.slice(), shown: () => state.shown,
      sub(t) { if (sub.textContent !== t) sub.textContent = t; },
      /* one scope on or off. A plain press on a chip adds it or takes it away; the last one up stays. */
      toggle(t) { if (!NAMES[t]) return; const i = state.on.indexOf(t); if (i >= 0) { if (state.on.length > 1) state.on.splice(i, 1); } else { state.on.push(t); state.on.sort((a, b) => types.indexOf(a) - types.indexOf(b)); } if (!state.shown) state.shown = true; apply(); },
      set(list, quiet) { const l = (Array.isArray(list) ? list : []).filter((t) => types.includes(t)); state.on = l.length ? l : [types[0]]; apply(quiet); },
      show(v) { state.shown = !!v; apply(); },
      /* the picture every scope that is up shows; opt goes to Blick Scope (time, area, skin) */
      feed(p, opt) {
        pic = p; last = opt || null; if (!state.shown) return;
        const needBlick = state.on.includes("blick") || state.on.includes("numbers");
        if (state.on.includes("blick") && scope) feedBlick();
        else if (needBlick && G.BlickScope) { try { const A = G.BlickScope.analyze(p, { samples: 40000 }), R = ref ? (ref._A || (ref._A = G.BlickScope.analyze(ref, { samples: 30000 }))) : null; reading = G.BlickScope.read(A, R); } catch (e) { reading = null; } }
        redraw();
      },
      reference(p) { ref = p || null; if (scope) scope.setReference(ref); },
      reading: () => reading,
      pane: (t) => panes[t] || null,
      redraw,
    };
    { const h = st.get("scopeH"); if (Number.isFinite(h) && h > 60) { root.style.setProperty("--scope-h", Math.round(h) + "px"); root.classList.add("sized"); } }
    { const up = st.get("scopeUp"); state.shown = up !== false; }
    api.set(o.on || st.get("scopes") || [types[0]], true);
    if (G.ResizeObserver) new ResizeObserver(() => redraw()).observe(body);
    return api;
  }

  G.BlickScopes = { draw, numbers, dock, zoom, NAMES, TIPS, ORDER };
})(typeof globalThis !== "undefined" ? globalThis : this);
