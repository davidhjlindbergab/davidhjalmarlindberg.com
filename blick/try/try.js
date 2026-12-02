/* Blick, "Try it": one still or one clip goes in, and the page shows it before and after the grade Blick's engine
   creates for it. Loaded at the end of /blick/try/, after blick.js. No build step: this is the file.

   The engine is the app's own, as released (engine/, made by make-engine.mjs from the app's files). It is asked for
   only when a picture has been chosen, and runs in a frame of this site that the visitor never sees. The picture is
   handed to it as a file in this browser; nothing is sent anywhere. What this page asks of the engine:
     open(file)    what its own file field and a drop call
     sample()      the clip it carries
     generate()    what its Generate button calls: one more look
     state()       whether it is busy, what it has open, the look's name and what the engine says of it
     frame(v, w)   the frame on screen, drawn by its own still renderer at up to w across: as it arrived (2) or graded (0)
   How far it has come is read off its own two progress lines, and Amount moves its own Amount slider. */
(function () {
  'use strict';
  var sec = document.getElementById('try'); if (!sec) return;
  function $(id) { return document.getElementById(id); }
  var drop = $('drop'), dropNo = $('dropNo'), pick = $('pick'), plain = $('plain'),
      fig = $('compare'), stage = $('stage'), cvB = $('before'), cvA = $('after'), hold = $('hold'), knob = $('knob'),
      tagB = $('tagBefore'), tagA = $('tagAfter'), say = $('say'), meter = $('meter'),
      again = $('again'), amount = $('amount'), amountOut = $('amountOut'), save = $('save'), said = $('said'), saidClip = $('saidClip'), tryNo = $('tryNo');
  var ENGINE = 'engine/grade.html?v=3.4.2', WIDEST = 1920, QUICK = 960;
  var NO = {
    file: 'That file could not be opened here. Try a PNG, a JPEG or an H.264 MP4.',
    kind: 'That is not a still or a clip. Try a PNG, a JPEG or an H.264 MP4.',
    load: 'The engine could not be loaded. Check the connection and choose the picture again.',
    grade: 'No grade could be made for that picture. Try another one.'
  };

  // ---- the engine: asked for once, the first time a picture is chosen ----
  var api = null, booting = null, frame = null, chain = Promise.resolve();
  function can() {            // WebGL 2 is what the engine draws with
    try { var g = document.createElement('canvas').getContext('webgl2'); if (!g) return false; var x = g.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); return true; } catch (e) { return false; }
  }
  function boot() {
    if (booting) return booting;
    booting = new Promise(function (ok, no) {
      var settled = false, box = document.createElement('div');
      // the engine's page looks for this, and stays shut without it
      window.BlickTry = {
        ready: function (a) { if (settled) return; settled = true; api = a; ok(a); },
        failed: function () { if (!settled) { settled = true; no(new Error('engine')); } else unable(); }
      };
      box.className = 'try-engine'; box.setAttribute('aria-hidden', 'true'); box.setAttribute('inert', ''); box.inert = true;
      frame = document.createElement('iframe'); frame.title = "Blick's color engine"; frame.tabIndex = -1; frame.setAttribute('aria-hidden', 'true');
      // a frame that has loaded and not answered is not the engine (the file is missing, or the connection gave out)
      frame.addEventListener('load', function () { setTimeout(function () { if (!settled) { settled = true; box.remove(); booting = null; no(new Error('load')); } }, 4000); });
      frame.src = ENGINE; box.appendChild(frame); document.body.appendChild(box);
    });
    return booting;
  }
  // the engine is asked one thing at a time, in the order it was asked
  function ask(fn) { var p = chain.then(fn, fn); chain = p.then(function () {}, function () {}); return p; }
  function inside(id) { try { return frame.contentDocument.getElementById(id); } catch (e) { return null; } }

  // ---- what the page shows ----
  var job = 0, has = false, clip = false, heldUrl = '', timer = 0;
  function state(s) { fig.setAttribute('data-state', s); var off = s !== 'done' || !has; again.disabled = off || engineDone(); amount.disabled = off; save.disabled = off; }
  function setHas(on) { has = on; fig.classList.toggle('has', on); }
  function engineDone() { var g = inside('gen'); return !!g && g.classList.contains('done'); }      // the engine has no more looks to give this frame
  function progress(text, p) { if (say.textContent !== text) say.textContent = text; meter.style.setProperty('--p', Math.max(0.02, Math.min(1, p)).toFixed(3)); }
  function shape(w, h) { if (w > 1 && h > 1) stage.style.setProperty('--ar', (w / h).toFixed(5)); tags(); }
  function unhold() { hold.textContent = ''; if (heldUrl) { URL.revokeObjectURL(heldUrl); heldUrl = ''; } }
  // while the engine works, the visitor's own picture is shown as the browser shows it
  function holdUp(file) {
    unhold(); if (!file) return;
    var img = isStill(file), el = document.createElement(img ? 'img' : 'video'), my = job;
    heldUrl = URL.createObjectURL(file); el.alt = '';
    if (!img) { el.muted = true; el.playsInline = true; el.preload = 'auto'; }
    el.addEventListener(img ? 'load' : 'loadeddata', function () { if (my === job && !has) shape(img ? el.naturalWidth : el.videoWidth, img ? el.naturalHeight : el.videoHeight); });
    el.addEventListener('error', function () { el.remove(); });
    el.src = heldUrl; hold.appendChild(el);
  }
  function idle(why) {         // back to where a picture goes in, saying why if something went wrong
    job++; clearInterval(timer); unhold(); setHas(false); fig.hidden = true; drop.hidden = false;
    dropNo.textContent = why || ''; dropNo.hidden = !why;
  }
  function tell(why) { tryNo.textContent = why || ''; tryNo.hidden = !why; }      // said under a picture that stays
  function unable() {          // the engine could not start here, or has stopped (the page says by itself when WebGL 2 is missing)
    job++; clearInterval(timer); unhold(); setHas(false); fig.hidden = true; drop.hidden = true; plain.hidden = false;
    $('plainSay').textContent = 'The engine has stopped in this browser.'; $('plainWhy').textContent = 'Load the page again to start it once more.';
  }

  // the picture is brought into view, under the bar, if it is not all there
  function seen() { var r = stage.getBoundingClientRect(), bar = $('bar'), top = bar ? bar.getBoundingClientRect().bottom : 0; if (r.top < top || r.bottom > innerHeight) fig.scrollIntoView({ block: 'start' }); }

  // how far the engine has come, read off its own two progress lines; and whether it has refused the file
  function watch(my) {
    clearInterval(timer);
    timer = setInterval(function () {
      if (my !== job || !api) { clearInterval(timer); return; }
      var veil = inside('veil'), status = inside('status'), pct = function (el) { var m = /([\d.]+)%/.exec((el && el.style.width) || ''); return m ? Math.min(1, +m[1] / 100) : 0; };
      if (veil && !veil.hidden) {
        var bar = inside('veilBar'), st = api.state();
        // its veil with words and no bar, while it is doing nothing: it could not open the file
        if (bar && bar.parentNode.hidden && !st.busy && !st.cooking) { idle(NO.file); return; }
        progress(clip ? 'Reading the clip' : 'Reading the picture', 0.12 + 0.28 * pct(bar));
      } else if (status && !status.hidden) progress('Creating the grade', 0.4 + 0.58 * pct(inside('statusBar')));
    }, 140);
  }

  function isStill(f) { return /^image\//.test(f.type || '') || /\.(png|jpe?g|webp|avif|gif|bmp|tiff?)$/i.test(f.name || ''); }
  function isClip(f) { return /^video\//.test(f.type || '') || /\.(mp4|m4v|mov|webm|mkv)$/i.test(f.name || ''); }

  // a picture has been chosen: the engine opens it, makes its first look by itself, and the page takes the two frames
  function run(source) {
    var my = ++job, before = null;
    clip = !source.sample && !isStill(source.file);
    dropNo.hidden = true; drop.hidden = true; plain.hidden = true; fig.hidden = false; tell(''); setHas(false); state('working');
    holdUp(source.sample ? null : source.file); if (source.sample && api) { var s0 = api.state(); if (s0.kind === 'sample') shape(s0.w, s0.h); }
    progress('Loading the engine', 0.05);
    seen();
    boot().then(function (a) {
      if (my !== job) return;
      progress(clip ? 'Reading the clip' : 'Reading the picture', 0.1);
      return ask(function () {
        if (my !== job) return;
        before = a.state(); watch(my);
        return source.sample ? a.sample() : a.open(source.file);
      }).then(function () {
        clearInterval(timer); if (my !== job) return;
        var st = a.state(), opened = source.sample ? st.kind === 'sample' : st.kind !== 'sample' && st.rev !== before.rev;
        if (!opened) { idle(NO.file); return; }
        if (!st.look) { idle(NO.grade); return; }
        amount.value = '100'; amountOut.textContent = '100';
        return show(my, true);
      });
    }).catch(function (e) {
      if (my !== job) return;
      if (e && e.message === 'load') idle(NO.load); else unable();
    });
  }

  // the two frames, from the engine: as the frame arrived, and with the look
  function paint(cv, c) { if (cv.width !== c.width || cv.height !== c.height) { cv.width = c.width; cv.height = c.height; } cv.getContext('2d').drawImage(c, 0, 0); }
  function show(my, fresh) {
    progress('Creating the grade', 0.99);
    return ask(function () { return fresh ? api.frame(2, WIDEST) : null; }).then(function (b) {
      if (my !== job) return;
      return ask(function () { return api.frame(0, WIDEST); }).then(function (g) {
        if (my !== job) return;
        if ((fresh && !b) || !g) { if (fresh) idle(NO.grade); else state('done'); return; }
        if (fresh) paint(cvB, b);
        paint(cvA, g); shape(g.width, g.height);
        var st = api.state(), clean = function (t) { t = String(t || ''); return /colobri/i.test(t) ? '' : t; }, name = clean(st.look), words = clean(st.say);
        said.textContent = name ? name + '.' + (words ? ' ' + words : '') : words;
        saidClip.hidden = st.kind !== 'video';
        var lost = !has && (!document.activeElement || document.activeElement === document.body || drop.contains(document.activeElement));
        setHas(true); unhold(); state('done'); tags();
        if (fresh && lost) { try { knob.focus({ preventScroll: true }); } catch (e) {} }
      });
    });
  }

  // Generate: one more look for the same picture
  function more() {
    if (!api || !has || fig.getAttribute('data-state') !== 'done') return;
    var my = ++job, n = api.state().looks;
    tell(''); state('working'); progress('Creating the grade', 0.4);
    ask(function () { if (my !== job) return; watch(my); return api.generate(); }).then(function () {
      clearInterval(timer); if (my !== job) return;
      if (api.state().looks === n) { state('done'); return; }      // nothing new: every look this frame has is made
      return show(my, false);
    }).catch(function () { if (my === job) state('done'); });
  }

  // Amount: the engine's own slider is moved, and the graded frame is drawn again; small while the ball moves, whole when it is let go
  var want = '', drawing = false;
  function push(final) {
    if (!api || !has) return;
    var el = inside('m_strength'); if (!el) return;
    el.value = amount.value; el.dispatchEvent(new Event('input', { bubbles: true })); if (final) el.dispatchEvent(new Event('change', { bubbles: true }));
    want = final || want === 'whole' ? 'whole' : 'quick'; pump();
  }
  function pump() {
    if (drawing || !want) return;
    var whole = want === 'whole', my = job; want = ''; drawing = true;
    ask(function () { return my === job ? api.frame(0, whole ? WIDEST : Math.min(WIDEST, QUICK)) : null; }).then(function (c) {
      drawing = false; if (my === job && c && has) paint(cvA, c); pump();
    }, function () { drawing = false; });
  }
  amount.addEventListener('input', function () { amountOut.textContent = amount.value; push(false); });
  amount.addEventListener('change', function () { push(true); });

  // ---- the line between Before and After: dragged anywhere on the picture, or moved with the keys ----
  var at = 0.5, grab = null, dragged = false, x0 = 0, y0 = 0;
  function tags() {
    var w = stage.clientWidth; if (!w) return;
    tagB.classList.toggle('off', at * w < tagB.offsetWidth + 30); tagA.classList.toggle('off', (1 - at) * w < tagA.offsetWidth + 30);
  }
  function move(v) {
    at = Math.max(0.04, Math.min(0.96, v)); var n = Math.round(at * 100);
    stage.style.setProperty('--at', (at * 100).toFixed(2) + '%'); knob.setAttribute('aria-valuenow', String(n));
    knob.setAttribute('aria-valuetext', 'Before ' + n + ' percent, After ' + (100 - n) + ' percent'); tags();
  }
  function where(e) { var r = stage.getBoundingClientRect(); return (e.clientX - r.left) / r.width; }
  // A mouse brings the line to where it is pressed. A finger that comes down on the picture may be about to scroll the
  // page instead, so the line waits until the finger has moved sideways, or is lifted where it came down.
  stage.addEventListener('pointerdown', function (e) {
    if (e.button || !has) return;
    grab = e.pointerId; dragged = e.pointerType !== 'touch'; x0 = e.clientX; y0 = e.clientY;
    try { stage.setPointerCapture(grab); } catch (x) {}
    if (dragged) move(where(e));
  });
  stage.addEventListener('pointermove', function (e) {
    if (e.pointerId !== grab) return;
    if (!dragged) { var dx = Math.abs(e.clientX - x0), dy = Math.abs(e.clientY - y0); if (dx < 6 || dx < dy) return; dragged = true; }
    move(where(e));
  });
  stage.addEventListener('pointerup', function (e) {
    if (e.pointerId !== grab) return;
    if (!dragged && Math.abs(e.clientX - x0) < 6 && Math.abs(e.clientY - y0) < 6) move(where(e));
    grab = null;
  });
  ['pointercancel', 'lostpointercapture'].forEach(function (n) { stage.addEventListener(n, function (e) { if (e.pointerId === grab) grab = null; }); });
  knob.addEventListener('keydown', function (e) {
    var d = { ArrowLeft: -0.02, ArrowDown: -0.02, ArrowRight: 0.02, ArrowUp: 0.02, PageDown: -0.1, PageUp: 0.1, Home: -1, End: 1 }[e.key];
    if (d && has) { e.preventDefault(); move(at + d); }
  });
  addEventListener('resize', tags);
  move(0.5);

  // ---- the picture to take along: the left half before, the right half after, in one PNG at the picture's own size ----
  function round(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
  function compose() {
    var w = cvB.width, h = cvB.height, c = document.createElement('canvas'), x = c.getContext('2d'), half = Math.round(w / 2), k = Math.max(0.5, Math.min(w, h * 1.7778) / 1920);
    c.width = w; c.height = h;
    x.drawImage(cvB, 0, 0, half, h, 0, 0, half, h);
    var q = cvA.width / w; x.drawImage(cvA, half * q, 0, cvA.width - half * q, cvA.height, half, 0, w - half, h);
    var lw = Math.max(1, Math.round(2 * k)); x.fillStyle = 'rgba(238, 243, 246, 0.92)'; x.fillRect(half - lw / 2, 0, lw, h);
    // the two names, as on the page
    var fs = Math.round(22 * k), bh = Math.round(40 * k), px = Math.round(14 * k), m = Math.round(26 * k), r = Math.round(9 * k);
    x.font = '500 ' + fs + 'px ' + (getComputedStyle(document.body).fontFamily || 'sans-serif'); x.textBaseline = 'middle'; x.textAlign = 'left';
    [['Before', 0], ['After', 1]].forEach(function (t) {
      var tw = Math.ceil(x.measureText(t[0]).width), bw = tw + 2 * px, bx = t[1] ? w - m - bw : m;
      x.fillStyle = 'rgba(0, 0, 0, 0.62)'; round(x, bx, m, bw, bh, r); x.fill();
      x.fillStyle = '#eef3f6'; x.fillText(t[0], bx + px, m + bh / 2 + fs * 0.04);
    });
    // the mark and the name, small, in the corner
    var eye = $('blick-eye'), word = $('blick-word');
    if (eye && word && window.Path2D) {
      var lh = Math.round(22 * k), s = lh / 730, lwid = 3778 * s, pad = Math.round(13 * k), bw2 = lwid + 2 * pad, bh2 = lh + 2 * pad;
      x.fillStyle = 'rgba(0, 0, 0, 0.62)'; round(x, w - m - bw2, h - m - bh2, bw2, bh2, r); x.fill();
      x.save(); x.translate(w - m - bw2 + pad, h - m - bh2 + pad); x.scale(s, s); x.translate(0, 720);
      x.save(); x.translate(720, -360); x.scale(90, 90); x.fillStyle = '#78c7ff'; x.fill(new Path2D(eye.getAttribute('d')), 'evenodd'); x.restore();
      x.translate(1739, 0); x.fillStyle = '#eef3f6'; x.fill(new Path2D(word.getAttribute('d')));
      x.restore();
    }
    return c;
  }
  function keep() {
    if (!has || fig.getAttribute('data-state') !== 'done') return;
    var my = job; save.disabled = true;
    // after whatever the engine is still drawing; and never from a small frame
    ask(function () { return my === job && cvA.width !== cvB.width ? api.frame(0, WIDEST) : null; }).then(function (c) {
      if (my !== job) return;
      if (c) paint(cvA, c);
      compose().toBlob(function (blob) {
        if (my === job) save.disabled = false;
        if (!blob) return;
        var a = document.createElement('a'), u = URL.createObjectURL(blob);
        a.href = u; a.download = 'blick-before-after.png'; a.style.display = 'none'; document.body.appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(u); a.remove(); }, 8000);
      }, 'image/png');
    }, function () { if (my === job) save.disabled = false; });
  }

  // ---- a picture comes in: dropped anywhere on the page, chosen, or the engine's own sample ----
  function take(f) {
    if (!f) return;
    // a file that is no picture is turned away; a picture that is already on the page stays
    if (!isStill(f) && !isClip(f)) { if (has && fig.getAttribute('data-state') === 'done') tell(NO.kind); else idle(NO.kind); return; }
    run({ file: f });
  }
  function carries(e) { var t = e.dataTransfer && e.dataTransfer.types; return !!t && [].indexOf.call(t, 'Files') >= 0; }
  var depth = 0;
  function wire() {
    $('choose').addEventListener('click', function () { pick.click(); });
    $('another').addEventListener('click', function () { pick.click(); });
    $('sample').addEventListener('click', function () { run({ sample: true }); });
    $('sampleToo').addEventListener('click', function () { run({ sample: true }); });
    pick.addEventListener('change', function () { var f = pick.files && pick.files[0]; pick.value = ''; take(f); });
    again.addEventListener('click', more);
    save.addEventListener('click', keep);
    addEventListener('dragenter', function (e) { if (!carries(e)) return; depth++; sec.classList.add('over'); });
    addEventListener('dragleave', function (e) { if (!carries(e)) return; depth = Math.max(0, depth - 1); if (!depth) sec.classList.remove('over'); });
    addEventListener('dragover', function (e) { if (!carries(e)) return; e.preventDefault(); try { e.dataTransfer.dropEffect = 'copy'; } catch (x) {} });
    addEventListener('drop', function (e) { if (!carries(e)) return; e.preventDefault(); depth = 0; sec.classList.remove('over'); take(e.dataTransfer.files && e.dataTransfer.files[0]); });
  }

  if (!can()) { drop.hidden = true; plain.hidden = false; return; }
  wire(); state('working');
})();
