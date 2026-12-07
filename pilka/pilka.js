/* Pilka's product page: the store switch, the fisherman, and the shot at the top.
   The fisherman is drawn by mascot.js, the one drawing the icon and the pictures are made from. The opening is one shot:
   still water and a grey float, then the fisherman, his rod and a float that moves. The words stand on the water line,
   and the full stop of the headline is the float. Everything is measured from the words as they are set, so it holds
   in any font, at any width and after the headline has been edited.
   ?at=cold or ?at=warm in the address holds the opening at its first or its last picture, for looking at. */
(function () {
  'use strict';
  var d = document, w = window;
  var $ = function (s) { return d.querySelector(s); };
  var each = function (s, f) { Array.prototype.forEach.call(d.querySelectorAll(s), f); };
  var reduce = !!(w.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  /* ---- the store (store.js). Prices are shown from the start. Until the store is live, every filled button asks to
     be told when Pilka is on sale. Live, the buttons lead to buy/, where a visitor chooses the month or the year and starts the 7 free days at the checkout (card first, from 1.6), and to each plan's checkout. */
  var store = w.PILKA_STORE || {};
  each('[data-bo-price]', function (el) { var p = store[el.getAttribute('data-bo-price')]; if (p && p.price) el.textContent = p.price; });
  if (store.live && store.download && store.monthly && store.monthly.checkout && store.yearly && store.yearly.checkout) {
    each('[data-bo-live]', function (el) { el.textContent = el.getAttribute('data-bo-live'); });
    each('[data-bo-try]', function (a) { a.textContent = 'Try it free for 7 days'; a.href = 'buy/'; });
    each('[data-bo-buy]', function (a) { var p = store[a.getAttribute('data-bo-buy')]; a.href = p.checkout + '?theme=dark'; a.textContent = a.getAttribute('data-bo-label'); a.setAttribute('data-lk-buy', ''); a.hidden = false; });
    each('[data-bo-only]', function (el) { el.hidden = false; });
  }

  /* ---- sections are pulled into focus as they come into view */
  if ('IntersectionObserver' in w && !reduce) {
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }); }, { rootMargin: '0px 0px -10% 0px' });
    each('.focus', function (n) { io.observe(n); });
  } else each('.focus', function (n) { n.classList.add('in'); });

  /* ---- the fisherman, wherever he stands: his eyes follow the pointer, and now and then he blinks */
  var draw = w.pilkaMascot, fishers = [], px = 0, py = 0, pointer = false;
  if (typeof draw !== 'function') return;
  function fisher(holder, opts, lid, rest) {
    holder.innerHTML = draw(opts);
    var svg = holder.querySelector('svg'), f = { holder: holder, svg: svg, eyes: svg.querySelector('.bm-eyes'), vb: opts.vb.split(' ').map(Number), seen: false, x: 0, y: 0, rest: rest || [-5, 2] };
    holder.style.setProperty('--lid', lid);
    fishers.push(f);
    if ('IntersectionObserver' in w) new IntersectionObserver(function (es) { f.seen = es[0].isIntersecting; if (f.seen) run(); }).observe(holder); else f.seen = true;
    (function blink() {
      if (!reduce && f.seen && !d.hidden) { holder.classList.add('blink'); setTimeout(function () { holder.classList.remove('blink'); }, 130); }
      setTimeout(blink, 2400 + Math.random() * 4400);
    })();
    return f;
  }
  function lids(f, v) { f.holder.style.setProperty('--lid', v); }
  w.addEventListener('pointermove', function (e) { if (e.pointerType === 'touch') return; px = e.clientX; py = e.clientY; pointer = true; }, { passive: true });
  function watch() {
    for (var i = 0; i < fishers.length; i++) {
      var f = fishers[i]; if (!f.seen || !f.eyes) continue;
      var tx = f.rest[0], ty = f.rest[1];
      if (pointer) {
        var r = f.svg.getBoundingClientRect(), ex = r.left + (draw.eyes[0] - f.vb[0]) / f.vb[2] * r.width, ey = r.top + (draw.eyes[1] - f.vb[1]) / f.vb[3] * r.height;
        var vx = px - ex, vy = py - ey, n = Math.sqrt(vx * vx + vy * vy) || 1, reach = Math.min(1, n / 260);
        tx = vx / n * 9 * reach; ty = vy / n * 5.5 * reach;
      }
      if (Math.abs(tx - f.x) > .2 || Math.abs(ty - f.y) > .2) { f.x = tx; f.y = ty; f.eyes.style.transform = 'translate(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px)'; }
    }
  }
  function startle(f, back) { lids(f, 0); f.holder.classList.add('blink'); setTimeout(function () { f.holder.classList.remove('blink'); }, 120); if (back != null) setTimeout(function () { lids(f, back); }, 1800); }

  /* the two who stand further down the page, each on his own water line with his mirror under it */
  each('.shore[data-fisher]', function (el, i) {
    var lantern = el.getAttribute('data-fisher') === 'lantern', mood = lantern ? .06 : .46;
    var o = { vb: lantern ? '-77 30 540 448' : draw.alone, rod: lantern, pilka: lantern, hand: lantern ? 'right' : null };
    var f = fisher(el.querySelector('.fisher'), Object.assign({ id: 'bs' + i }, o), mood, lantern ? [-6, 3] : [-6, 1]);
    var glass = d.createElement('div'); glass.className = 'glass'; glass.setAttribute('aria-hidden', 'true');
    glass.innerHTML = draw(Object.assign({ id: 'bg' + i, grain: false, decor: true }, o));
    el.appendChild(glass);
    el.addEventListener('click', function () { startle(f, mood); });
  });

  /* ---- the shot at the top */
  var hero = d.getElementById('hero'), raf = 0, heroSeen = true;
  var frame = function () { raf = 0; if (d.hidden) return; var more = false; if (hero && heroSeen) { step(); more = true; } for (var i = 0; i < fishers.length; i++) if (fishers[i].seen) more = true; watch(); if (more) raf = requestAnimationFrame(frame); };
  function run() { if (!raf && !reduce) raf = requestAnimationFrame(frame); }
  var step = function () {};
  d.addEventListener('visibilitychange', function () { if (!d.hidden) run(); });
  if (!hero) { run(); return; }

  var stage = d.getElementById('stage'), h1 = d.getElementById('h1'), who = d.getElementById('who'), rig = d.getElementById('rig'), hud = d.getElementById('hud'), again = d.getElementById('again');
  var el = function (id) { return d.getElementById(id); };
  var lit = el('lit'), dull = el('dull'), rod = el('rod'), fline = el('fline'), rings = el('rings'), dullfig = el('dullfig'), dullrod = el('dullrod'), dullline = el('dullline');
  var balls = lit.querySelectorAll('.ball'), glow = lit.querySelector('.glow');
  var scene = { vb: draw.alone, rod: false, float: false, hand: 'left' };
  var me = fisher(who, Object.assign({ id: 'bm' }, scene), .08, [-5, 2]), VB = me.vb, G = null;
  el('who-mirror').innerHTML = draw(Object.assign({ id: 'br', grain: false, decor: true }, scene));

  /* the words' mirror in the water */
  var mirror = d.createElement('div');
  mirror.className = 'h1 mirror'; mirror.setAttribute('aria-hidden', 'true');
  mirror.innerHTML = h1.innerHTML; stage.appendChild(mirror);

  function at(node, hr) { var r = node.getBoundingClientRect(); return { x: r.left - hr.left, y: r.bottom - hr.top }; }
  function layout() {
    var hr = hero.getBoundingClientRect(), W = hr.width, H = hr.height;
    if (!W) return;
    rig.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    var em = parseFloat(getComputedStyle(h1).fontSize), R = em * 0.16, k = R / 20;
    var warm = at(h1.querySelector('.warm-line .stop'), hr), cold = at(h1.querySelector('.cold-line .stop'), hr), wy = warm.y;
    var sr = stage.getBoundingClientRect(), hh = h1.getBoundingClientRect();
    hero.style.setProperty('--wy', wy + 'px');
    hero.style.setProperty('--drop', (sr.bottom - hr.top - wy) + 'px');
    /* the mirror lies exactly under the words, turned over at the water line and fading with depth */
    var oy = wy - (hh.top - hr.top), fade = em * 0.78, mask = 'linear-gradient(to bottom,transparent ' + (oy - fade) + 'px,rgba(0,0,0,.6) ' + oy + 'px,transparent ' + oy + 'px)';
    mirror.style.cssText = 'left:' + (hh.left - sr.left) + 'px;top:' + (hh.top - sr.top) + 'px;width:' + hh.width + 'px;transform-origin:0 ' + oy + 'px;-webkit-mask-image:' + mask + ';mask-image:' + mask;
    var fr = me.svg.getBoundingClientRect(), mw = fr.width, mh = fr.height;
    var hand = { x: fr.left - hr.left + (draw.hand.left[0] - VB[0]) / VB[2] * mw, y: fr.top - hr.top + (draw.hand.left[1] - VB[1]) / VB[3] * mh };
    var F = { x: warm.x + R * 1.35, y: wy }, Fc = { x: cold.x + R * 1.35, y: wy };
    /* his rod: steep from the hand, bending towards the float as a rod does under a little weight */
    var dx = hand.x - F.x;
    var tip = { x: Math.max(F.x + R * 2.2, hand.x - clamp(dx * 0.56, mw * 0.3, mw * 1.08)), y: hand.y - clamp(dx * 0.34, mh * 0.3, mh * 0.66) };
    tip.y = Math.min(tip.y, wy - em * 1.25);
    G = { R: R, k: k, wy: wy, F: F, Fc: Fc, hand: hand, tip: tip, em: em };
    lit.setAttribute('transform', 'translate(' + F.x + ' ' + wy + ') scale(' + k + ')');
    dull.setAttribute('transform', 'translate(' + Fc.x + ' ' + wy + ') scale(' + k + ')');
    var g = el('rg-rod'); g.setAttribute('x1', tip.x); g.setAttribute('y1', tip.y); g.setAttribute('x2', hand.x); g.setAttribute('y2', hand.y);
    /* the dead day's fisherman sits where ours will stand, at half his height */
    var s = clamp(mh * 0.46, 96, 210) / 200, fx = fr.left - hr.left + mw * 0.5 - 60 * s, fy = wy - 200 * s;
    dullfig.setAttribute('transform', 'translate(' + fx + ' ' + fy + ') scale(' + s + ')');
    var dh = { x: fx + 88 * s, y: fy + 130 * s }, dt = { x: Math.max(Fc.x + R * 2.4, dh.x - clamp((dh.x - Fc.x) * 0.5, 60 * s, 190 * s)), y: dh.y - 64 * s };
    if (h1.querySelector('.cold-line').getBoundingClientRect().height > em * 1.6) dt.y = Math.max(dt.y, wy - em * 0.82);   /* under the first line, when the words take two */
    dullrod.setAttribute('d', 'M' + dh.x + ' ' + dh.y + ' L' + dt.x + ' ' + dt.y);
    dullline.setAttribute('d', 'M' + dt.x + ' ' + dt.y + ' L' + Fc.x + ' ' + (wy - 37 * k));
    place(hero.classList.contains('cold') ? Fc : F);
    pose(0, 0, 0);
  }
  function place(P) { if (!G) return; hud.style.left = (P.x + G.R * 2.1) + 'px'; hud.style.top = (G.wy + 11) + 'px'; }

  /* one picture: where the float is, and the rod and line that follow it */
  function pose(bob, turn, dip) {
    if (!G) return;
    var y = bob + dip, k = G.k, F = G.F, tip = { x: G.tip.x - dip * 0.1, y: G.tip.y + dip * 0.3 };
    for (var i = 0; i < balls.length; i++) balls[i].setAttribute('transform', 'translate(0 ' + (y / k) + ') rotate(' + turn + ' 0 2)');
    var hx = G.hand.x, hy = G.hand.y, cx = hx - (hx - tip.x) * 0.36, cy = tip.y - (hy - tip.y) * 0.12;
    rod.setAttribute('d', 'M' + hx + ' ' + hy + ' Q' + cx + ' ' + cy + ' ' + tip.x + ' ' + tip.y);
    var top = { x: F.x + Math.sin(turn * Math.PI / 180) * 45 * k, y: G.wy + y - 45 * k }, sag = clamp(1 - dip / (G.R * 1.6), 0, 1);
    var mx = (tip.x + top.x) / 2 + (tip.x - top.x) * 0.12 * sag, my = (tip.y + top.y) / 2 + (top.y - tip.y) * 0.14 * sag;
    fline.setAttribute('d', 'M' + tip.x + ' ' + tip.y + ' Q' + mx + ' ' + my + ' ' + top.x + ' ' + top.y);
  }

  /* a bite: the float goes under, comes back and settles, and the water answers */
  var biteAt = -1, bites = 0, nextBite = 0, t0 = performance.now();
  function now() { return (performance.now() - t0) / 1000; }
  function bite() {
    if (!hero.classList.contains('cast') || !G) return;
    biteAt = now(); bites++;
    say(bites === 1 ? 'A bite' : bites === 12 ? '12 bites. He can do this all night.' : bites + ' bites');
    lids(me, 0);
    if (reduce || !rings.animate) return;
    for (var i = 0; i < 3; i++) (function (i) {
      var e = d.createElementNS('http://www.w3.org/2000/svg', 'ellipse');
      e.setAttribute('rx', 26); e.setAttribute('ry', 3.6); e.setAttribute('vector-effect', 'non-scaling-stroke'); e.style.transformBox = 'fill-box'; e.style.transformOrigin = 'center'; e.style.opacity = 0;
      rings.appendChild(e);
      var a = e.animate([{ transform: 'scale(1)', opacity: 0 }, { opacity: .8, offset: .12 }, { transform: 'scale(' + (5.6 + i * 1.5) + ')', opacity: 0 }], { duration: 2100 + i * 380, delay: 60 + i * 260, easing: 'cubic-bezier(.2,.6,.3,1)' });
      a.onfinish = function () { e.remove(); };
    })(i);
    glow.animate([{ opacity: .6 }, { opacity: 1, offset: .2 }, { opacity: .6 }], { duration: 1500, easing: 'ease-out' });
  }
  function dipAt(s) {                      /* a quick plunge, then a damped rise */
    if (s < 0 || s > 2.6) return 0;
    var A = G.R * 2.05, p = 0.13;
    return s < p ? A * (1 - Math.pow(1 - s / p, 2)) : A * Math.exp(-3.3 * (s - p)) * Math.cos(8.4 * (s - p));
  }
  step = function () {
    if (!G) return;
    var t = now();
    if (hero.classList.contains('live') && t > nextBite) { bite(); nextBite = t + 5.5 + Math.random() * 5; }
    pose(Math.sin(t * 1.85) * 1.7, Math.sin(t * 1.85 + .9) * 2.6, biteAt < 0 ? 0 : dipAt(t - biteAt));
  };

  /* the small line of text by the float */
  function say(text) { hud.textContent = text; hud.classList.remove('out'); }
  function hush() { hud.classList.add('out'); }

  /* the shot: cold open, he arrives, he casts, they bite */
  var timers = [], tick = 0;
  function later(ms, fn) { timers.push(setTimeout(fn, ms)); }
  function clear() { timers.forEach(clearTimeout); timers = []; clearInterval(tick); }
  function state(names) { hero.className = 'hero ' + names; }
  function play() {
    clear(); biteAt = -1; bites = 0; state('cold boot'); lids(me, .46); layout();
    var s = 0; say('Still for 0:00'); if (G) place(G.Fc);
    tick = setInterval(function () { s++; if (hero.classList.contains('cold')) hud.textContent = 'Still for 0:' + (s < 10 ? '0' : '') + s; }, 1000);
    requestAnimationFrame(function () { requestAnimationFrame(function () { hero.classList.remove('boot'); }); });
    later(3300, function () { hero.classList.remove('cold'); hero.classList.add('arrive'); hush(); });
    later(4300, function () { hero.classList.add('cast'); if (G) place(G.F); });
    later(5000, function () { hero.classList.add('live'); nextBite = now() + .9; });
    run();
  }
  function settle() {                      /* straight to the picture as it stays */
    clear(); state('arrive cast live still'); lids(me, .08); layout(); if (G) place(G.F); hush(); nextBite = now() + 2.5;
    requestAnimationFrame(function () { requestAnimationFrame(function () { hero.classList.remove('still'); }); });
    run();
  }
  function skip() {
    if (!hero.classList.contains('cold')) return;
    clear(); state('arrive'); hush();
    later(350, function () { hero.classList.add('cast'); if (G) place(G.F); });
    later(800, function () { hero.classList.add('live'); nextBite = now() + .8; });
  }

  /* the shot plays once in a visit; after that the page opens on the picture as it stays */
  var want = (/[?&]at=(\w+)/.exec(location.search) || [])[1], shown = false;
  try { shown = sessionStorage.getItem('pilka.shot') === '1'; sessionStorage.setItem('pilka.shot', '1'); } catch (e) {}
  if (want === 'cold') { play(); clear(); }
  else if (reduce || want === 'warm' || shown || w.scrollY > 60 || location.hash.length > 1) settle();
  else play();

  w.addEventListener('scroll', function () { if (w.scrollY > 60) skip(); }, { passive: true });
  w.addEventListener('keydown', skip);
  again.addEventListener('click', function () { w.scrollTo(0, 0); play(); });
  el('hit').addEventListener('click', function () { bite(); nextBite = now() + 6; });
  who.addEventListener('click', function () { startle(me, null); });

  if ('ResizeObserver' in w) new ResizeObserver(layout).observe(hero); else w.addEventListener('resize', layout);
  if (d.fonts && d.fonts.ready) d.fonts.ready.then(layout);
  w.addEventListener('load', layout);
  if ('IntersectionObserver' in w) new IntersectionObserver(function (es) { heroSeen = es[0].isIntersecting; if (heroSeen) run(); }).observe(hero);
})();
