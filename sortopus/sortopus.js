/* Sortopus's product page: the store switch, and the Sortopus at work at the top.
   The Sortopus is the app's own (octo.js is the same file the app runs), so what moves here is what moves there. */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var each = function (s, f) { Array.prototype.forEach.call(document.querySelectorAll(s), f); };

  /* ---- the store (store.js). Prices are shown from the start. Until the store is live, every filled button asks to
     be told when Sortopus is on sale. Live, the buttons lead to the trial and to each plan's checkout. */
  var store = window.SORTOPUS_STORE || {};
  each('[data-or-price]', function (el) { var p = store[el.getAttribute('data-or-price')]; if (p && p.price) el.textContent = p.price; });
  each('[data-or-plan]', function (el) { var p = store[el.getAttribute('data-or-plan')]; if (!p || !p.price) el.hidden = true; });   // a plan that is not in the store is not shown
  if (store.live && store.download && store.monthly && store.monthly.checkout && store.yearly && store.yearly.checkout) {
    // the trial: /sortopus/download/ picks the Mac or the Windows file for the visitor's computer
    // card first (9 Dec 2026): the 14 free days begin at the checkout, which /sortopus/buy/ leads to
    each('[data-or-try]', function (a) { a.textContent = 'Try it free for 14 days'; a.href = 'buy/'; });
    phone();
    each('[data-or-buy]', function (a) { var p = store[a.getAttribute('data-or-buy')]; if (!p || !p.checkout) return; a.href = p.checkout + '?theme=dark'; a.textContent = a.getAttribute('data-or-label'); a.setAttribute('data-lk-buy', ''); a.hidden = false; });
    each('[data-or-live]', function (el) { el.textContent = el.getAttribute('data-or-live'); });
    each('[data-or-only]', function (el) { el.hidden = false; });
  }

  /* ---- on a phone or a tablet (David, 13 Dec 2026: "För Sortopus på mobilen låt knappen istället vara skicka till
     deras email som vi har på Andrum"). Sortopus runs on a computer, so the trial buttons become "Send the link to my
     computer", as on Andrum's page: /download-gate.js asks for the address first (filed, and handed to Napp), puts it in
     as the e-mail's recipient, and then the share menu or the mail app opens with the link to this page. An ad's
     campaign names travel with the link, so a trial started on the computer still shows which ad it came from. */
  function phone() {
    var ua = navigator.userAgent || '';
    if (!(/iPhone|iPod|iPad|Android/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1))) return;
    var page;
    try {
      page = new URL('https://davidhjalmarlindberg.com/sortopus/');
      var q = new URLSearchParams(location.search), keys = ['utm_source', 'utm_campaign', 'utm_content', 'utm_term'];
      keys.forEach(function (k) { var v = q.get(k); if (v) page.searchParams.set(k, v.slice(0, 120)); });
      page.searchParams.set('utm_medium', 'sent-from-phone');
    } catch (e) { return; }
    var subject = 'Sortopus: 14 days free', text = 'Try Sortopus on your Mac or Windows computer, free for 14 days:';
    var mail = 'mailto:?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(text + '\n' + page.href);
    each('[data-or-try]', function (a) {
      a.textContent = 'Send the link to my computer';
      a.href = mail;
      a.setAttribute('data-or-send', '');
      a.setAttribute('data-gate', 'Sortopus');
      a.setAttribute('data-gate-mailto', '');
      a.setAttribute('data-gate-file', 'Link to a computer');
      a.setAttribute('data-gate-title', 'Send Sortopus to your computer');
      a.setAttribute('data-gate-text', 'Sortopus runs on a Mac or a Windows computer. Leave your e-mail address, then send yourself the link.');
      a.addEventListener('click', function (e) {
        if (!navigator.share) return;                                            // the mail app, with the address in
        e.preventDefault();
        navigator.share({ title: subject, text: text, url: page.href }).catch(function (err) {
          if (!err || err.name !== 'AbortError') location.href = a.href;        // sharing isn't allowed here: the mail app
        });
      });
    });
    each('[data-or-phone]', function (el) { el.hidden = false; });
  }

  /* ---- the Sortopus at the top: it takes loose files from the pile, one at a time, and throws each to the project it
     belongs to, where it turns green. Its eyes follow the pointer; near it, its arms flow; pressed, it squeezes. */
  var desk = $('#desk');
  if (!desk || typeof octo !== 'function') return;
  var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var who = $('#who'), pet = octo(Math.min(220, desk.clientWidth * 0.42), 'idle', { tiles: still });
  who.append(pet);
  if (still) return;
  var shelves = Array.prototype.slice.call(document.querySelectorAll('.shelf')), pile = Array.prototype.slice.call(document.querySelectorAll('.pile i'));
  var seen = true, busyUntil = 0, turn = 0;
  var centre = function (el) { var r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };

  function fly(from, to, done) {
    var tint = document.createElement('i'), cube = document.createElement('span');
    cube.className = 'cube'; cube.append(tint); document.body.append(cube);
    var x0 = from[0], y0 = from[1], x1 = to[0], y1 = to[1], far = Math.hypot(x1 - x0, y1 - y0);
    var cx = (x0 + x1) / 2, cy = Math.min(y0, y1) - Math.min(200, 40 + far * 0.3), frames = [], s0 = Math.max(0.5, (from[2] || 20) / 20);
    for (var k = 0; k <= 22; k++) {
      var t = k / 22, u = 1 - t, x = u * u * x0 + 2 * u * t * cx + t * t * x1, y = u * u * y0 + 2 * u * t * cy + t * t * y1;
      frames.push({ transform: 'translate(' + (x - 10).toFixed(1) + 'px,' + (y - 10).toFixed(1) + 'px) rotate(' + (260 * t).toFixed(0) + 'deg) scale(' + (s0 + (0.5 - s0) * t + 0.3 * Math.sin(Math.PI * t)).toFixed(3) + ')' });
    }
    var ms = Math.max(520, Math.min(860, 420 + far * 0.6));
    var run = cube.animate(frames, { duration: ms, easing: 'cubic-bezier(.3,.05,.55,1)', fill: 'both' });
    tint.animate([{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1, offset: 0.72 }, { opacity: 1 }], { duration: ms, fill: 'both' });   // gold while loose, green once it has a place
    run.onfinish = function () { cube.remove(); done(); };
  }

  function sortOne() {
    if (!seen || document.hidden || performance.now() < busyUntil) return;
    var shelf = shelves[turn % shelves.length], loose = pile[turn % pile.length];
    turn += 1;
    loose.classList.add('gone');
    setTimeout(function () { loose.classList.remove('gone'); }, 5200);         // the pile never runs out: that is the point of Sortopus
    busyUntil = performance.now() + octoThrow(pet, 1, function (i, from) {
      fly(from, centre(shelf), function () {
        var row = shelf.querySelector('span'), n = shelf.querySelector('em');
        if (row.children.length >= 14) row.textContent = '';
        row.append(document.createElement('i'));
        n.textContent = String(Number(n.textContent) + 1);
        shelf.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.04)' }, { transform: 'scale(1)' }], { duration: 300, easing: 'ease-out' });
      });
    }) + 250;
  }
  setInterval(sortOne, 1750);
  setTimeout(sortOne, 900);

  if ('IntersectionObserver' in window) new IntersectionObserver(function (e) { seen = e[0].isIntersecting; }).observe(desk);
  window.addEventListener('pointermove', function (e) { if (seen) octoLook(pet, e.clientX, e.clientY); }, { passive: true });
  who.addEventListener('pointerenter', function () { octoEnergy(pet, 1); });
  who.addEventListener('pointerleave', function () { octoEnergy(pet, 0); });
  who.addEventListener('focus', function () { octoEnergy(pet, 1); });
  who.addEventListener('blur', function () { octoEnergy(pet, 0); });
  who.addEventListener('click', function () { octoPoke(pet, performance.now() > busyUntil); });
})();
