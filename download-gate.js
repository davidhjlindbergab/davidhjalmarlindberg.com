/* davidhjalmarlindberg.com: the download first, then an offer of tips by e-mail.

   Since 1 Dec 2026 (David: "ladda ner först, e-post efteråt", for Andrum, Blick, Ordna and Bobber) a trial download
   starts at once. Then the visitor is offered a few short e-mails with tips for the first days and a reminder before
   the trial ends, and can leave an address or not. The e-mails themselves are sent by the trial system, Bobber (Napp),
   which this hands the address to (window.BobberNapp, from the product's Napp script).
     - A link marked data-gate="<product>" (Andrum's Download for Mac and Download for Windows) downloads as any link
       does; a moment later a small dialog offers the tips.
     - A link marked data-gate-mailto (Andrum's "Send the link to my computer", on a phone) still asks first: the address
       is what the link is for, it becomes the e-mail's recipient.
     - The download pages (/blick/download/, /ordna/download/, /bobber/download/) call DownloadGate.run with `after`,
       an element in the "Your download is starting" part: the download starts and the offer appears there.

   The address goes to the site's collector, the same Google Apps Script web app as /stats.js. stats-collector.gs
   writes one row per download to the tab "E-post" in the Google Sheet "Statistik för davidhjalmarlindberg.com":
   time, address, product, file, where they came from and the page.

   The browser remembers the address (localStorage), so a visitor is asked once: their next download goes straight
   through and is written down with the same address. A buyer's address comes from the checkout instead (see buyer
   below), written down as a purchase. Buyers are never asked: back from the checkout (?bought=),
   or with Andrum's thank-you panel showing, or a purchase remembered by Andrum's store.js.

   If the dialog can't be shown (a browser without <dialog>), nothing is offered. The files themselves stay where they
   are, so a direct link to one still works: this offers, it doesn't lock.

   A product that is not out yet (Blick since 1 Dec 2026, David: "Pausa möjligheten att ladda ner Blick ... ett coming
   soon istället där man får skriva upp sig om man vill veta") asks for an address to be told the day it is:
     - A link marked data-notify="<product>" opens a small dialog (its href, an e-mail link, is what a browser without
       script or without <dialog> gets). DownloadGate.notify({ product, mount }) puts the same form in a page instead.
     - The address is filed like a download, with "Coming soon" in the Fil column and t: 'notify' (the collector writes
       Typ "anmälan" from its version 4; before that "nedladdning"). It is not handed to the trial system: nobody is on
       a trial.

   Link attributes:
     data-gate          the product: Andrum, Blick, Sortopus (Ordna until 8 Dec 2026) or Bobber
     data-gate-title    the dialog's heading (default "Download <product>")
     data-gate-text     the line under it
     data-gate-file     what is written in the sheet's Fil column (default: the file's name, from href)
     data-gate-mailto   an e-mail link to the visitor themselves: their address is put in as its recipient

   ?stats=test on the page sends the address to the tab "E-post test" instead. */
(function () {
  'use strict';
  var COLLECTOR = 'https://script.google.com/macros/s/AKfycbzAxRBJJ3Ye9d7uVjYTOEIfM--ebkrDToTGJ05YVL8s1462Mr4qS8DPadJ7mMQ_NW7Q/exec';
  var HOST = 'davidhjalmarlindberg.com';
  /* Ordna became Sortopus on 8 Dec 2026. The collector (stats-collector.gs, as deployed) takes an address only for a product
     it knows, and it knows this one as Ordna until it is deployed again with Sortopus in its list. So the sheet's Produkt
     column keeps saying Ordna for now, and no address is turned away. Once the collector knows Sortopus, take this out. */
  var KNOWN_AS = { Sortopus: 'Ordna' };
  var KEY = 'davidhjalmarlindberg.email';
  var ADDRESS = /^[^\s@<>()",;:\\]+@[^\s@<>()",;:\\]+\.[^\s@<>()",;:\\.]{2,}$/;

  function valid(email) { return typeof email === 'string' && email.length <= 254 && ADDRESS.test(email); }

  function remembered() {
    try {
      var v = JSON.parse(localStorage.getItem(KEY) || 'null');
      return v && valid(v.e) ? v : null;
    } catch (e) { return null; }
  }
  function remember(email) {
    try { localStorage.setItem(KEY, JSON.stringify({ e: email })); } catch (e) {}
  }

  function storedKey(prefix) {
    try {
      for (var i = 0; i < localStorage.length; i++) if ((localStorage.key(i) || '').indexOf(prefix) === 0) return true;
    } catch (e) {}
    return false;
  }
  function bought(product) {
    if (/[?&]bought=/.test(location.search)) return true;
    if (product === 'Andrum') {
      var thanks = document.querySelector('[data-an-thanks]');
      if (thanks && !thanks.hidden) return true;
      return storedKey('andrum-bought-');
    }
    return false;
  }

  function source(q) {
    var s = q.get('utm_source');
    if (s) return s;
    try {
      var r = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, '') : '';
      return r && r !== HOST ? r : '';
    } catch (e) { return ''; }
  }

  /* One message that both versions of the collector understand. The one from before 17 Nov 2026 knows nothing of
     addresses: it reads k, n, x, p and test, and files the address as a download (nedladdning) in its tab Test.
     The new one (stats-collector.gs) sees lead: 1, writes the
     whole row to the tab E-post, and moves what the old one filed there once. */
  /* Napp, Bobber's view of each trial (the Andrum page loads it): a download's address goes there too, with the link.
     Not a buyer's, and nothing on pages without it. */
  var lastHref = '';
  function napp(email, buyer) {
    if (buyer || !window.BobberNapp || typeof window.BobberNapp.lead !== 'function') return;
    try { window.BobberNapp.lead(email, /^https:/.test(lastHref) ? lastHref : ''); } catch (e) {}
  }

  function send(product, file, email, buyer, kind) {
    var q = new URLSearchParams(location.search), test = q.get('stats') === 'test';
    var lead = {
      v: 1, k: 'ev', n: test ? 'out' : 'dl', x: email, test: 1,
      lead: 1, e: email, pr: KNOWN_AS[product] || product, f: file || '',
      p: location.pathname.replace(/\/index\.html$/, '/'), s: source(q), c: q.get('utm_campaign') || ''
    };
    if (test) lead.lt = 1;
    if (buyer) { lead.t = 'buy'; lead.nm = String(buyer.name || '').slice(0, 80); }
    if (kind === 'notify') lead.t = 'notify';
    if (location.protocol !== 'https:' || location.hostname !== HOST) {   // (previews and copies elsewhere send nothing)
      if (window.console) console.info('[download-gate] would send', lead);
      return;
    }
    if (kind !== 'notify') napp(email, buyer);
    var body = JSON.stringify(lead);
    try {
      fetch(COLLECTOR, { method: 'POST', body: body, mode: 'no-cors', credentials: 'omit', keepalive: true }).catch(function () {});
    } catch (e) {
      try { navigator.sendBeacon(COLLECTOR, body); } catch (e2) {}
    }
  }

  // ------------------------------------------------------------------------------------------------ the look
  var CSS = [
    '.dg{box-sizing:border-box;width:min(440px,calc(100vw - 32px));max-width:none;max-height:calc(100dvh - 32px);margin:auto;padding:0;border:0;border-radius:22px;background:transparent;color:var(--dg-ink,#f5f5f7);font:inherit;overflow:visible}',
    '.dg::backdrop{background:rgba(0,0,0,.62);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}',
    '.dg__form{position:relative;box-sizing:border-box;max-height:calc(100dvh - 32px);overflow:auto;padding:30px 28px 26px;border-radius:22px;background:var(--dg-panel,rgba(22,22,24,.96));box-shadow:inset 0 0 0 1px var(--dg-line,rgba(255,255,255,.14)),0 30px 80px rgba(0,0,0,.55);text-align:left}',
    '.dg__form--inline{max-width:440px;max-height:none;overflow:visible;margin:28px 0 0;padding:0;background:none;box-shadow:none}',
    '.dg__title{margin:0 44px 8px 0;font-family:var(--dg-title-font,inherit);font-size:var(--dg-title-size,24px);font-weight:var(--dg-title-weight,600);line-height:1.2;letter-spacing:-.015em;color:var(--dg-ink,#f5f5f7)}',
    '.dg__text{margin:0 0 22px;font-size:17px;line-height:1.45;color:var(--dg-mist,rgba(245,245,247,.72))}',
    '.dg__label{display:block;margin:0 0 8px;font-size:14px;font-weight:500;line-height:1.3;color:var(--dg-mist,rgba(245,245,247,.72))}',
    '.dg__input{display:block;box-sizing:border-box;width:100%;height:50px;margin:0;padding:0 16px;border:0;border-radius:14px;background:rgba(255,255,255,.06);box-shadow:inset 0 0 0 1px var(--dg-line,rgba(255,255,255,.16));color:var(--dg-ink,#f5f5f7);font-family:inherit;font-size:17px;line-height:50px;-webkit-appearance:none;appearance:none}',
    '.dg__input::placeholder{color:var(--dg-dim,rgba(245,245,247,.42))}',
    '.dg__input:focus{outline:none;box-shadow:inset 0 0 0 1.5px var(--dg-focus,#f5f5f7)}',
    '.dg__input[aria-invalid="true"]{box-shadow:inset 0 0 0 1.5px var(--dg-error,#ff9b8f)}',
    '.dg__error{margin:8px 0 0;font-size:14px;line-height:1.4;color:var(--dg-error,#ff9b8f)}',
    '.dg__go{display:inline-flex;align-items:center;justify-content:center;height:44px;margin:22px 0 0;padding:0 22px;border:0;border-radius:22px;background:var(--dg-ink,#f5f5f7);color:var(--dg-on-ink,#000);font-family:inherit;font-size:17px;font-weight:400;line-height:1;white-space:nowrap;cursor:pointer;transition:background .2s}',
    '.dg__go:hover{background:var(--dg-hover,#fff)}',
    '.dg__go:focus-visible,.dg__close:focus-visible,.dg__fine a:focus-visible{outline:2px solid var(--dg-focus,#f5f5f7);outline-offset:3px}',
    '.dg__fine{margin:18px 0 0;font-size:13px;line-height:1.45;color:var(--dg-dim,rgba(245,245,247,.5))}',
    '.dg__fine a{color:inherit;text-decoration:underline;text-underline-offset:2px}',
    '.dg__close{position:absolute;top:16px;right:16px;display:grid;place-items:center;width:36px;height:36px;margin:0;padding:0;border:0;border-radius:50%;background:rgba(255,255,255,.08);color:var(--dg-mist,rgba(245,245,247,.72));cursor:pointer;transition:background .2s,color .2s}',
    '.dg__close:hover{background:rgba(255,255,255,.14);color:var(--dg-ink,#f5f5f7)}',
    '.dg__hp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}',
    '@media (max-width:480px){.dg__form{padding:26px 20px 22px}.dg__form--inline{padding:0}}',
    '@media (prefers-reduced-motion:no-preference){.dg[open]{animation:dg-in .3s ease-out}.dg[open]::backdrop{animation:dg-fade .3s ease-out}}',
    '@keyframes dg-in{from{opacity:0;filter:blur(8px)}}',
    '@keyframes dg-fade{from{opacity:0}}'
  ].join('\n');

  function style() {
    if (document.getElementById('dg-style')) return;
    var s = document.createElement('style');
    s.id = 'dg-style';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  var uid = 0;
  // the form: heading (in the dialog), a line, the address, the button, the small print
  function form(o, inline, done) {
    if (o.notify && !o.title) o.title = 'Tell me when ' + o.product + ' is out';
    var id = 'dg-' + (++uid);
    var f = el('form', 'dg__form' + (inline ? ' dg__form--inline' : ''));
    f.noValidate = true;
    f.setAttribute('aria-label', o.title || 'Download ' + o.product);
    if (!inline) {
      var close = el('button', 'dg__close');
      close.type = 'button';
      close.setAttribute('aria-label', 'Close');
      close.innerHTML = '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2 2l10 10M12 2L2 12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" fill="none"/></svg>';
      f.appendChild(close);
      var h = el('h2', 'dg__title', o.title || 'Download ' + o.product);
      h.id = id + '-title';
      f.appendChild(h);
    }
    if (o.tips && inline) {
      var ht = el('h2', 'dg__title', o.title || 'Get the most out of ' + o.product);
      ht.id = id + '-title';
      f.appendChild(ht);
    }
    if (o.text !== '') f.appendChild(el('p', 'dg__text', o.text || (o.notify
      ? o.product + ' is coming soon. Leave your e-mail address and I\u2019ll write to you the day it\u2019s out.'
      : o.tips
      ? 'A few short e-mails with tips for your first days with ' + o.product + ', and a reminder before your trial ends. Leave your address if you would like them.'
      : 'Leave your e-mail address and the download starts straight away.')));

    var label = el('label', 'dg__label', 'E-mail address');
    label.htmlFor = id + '-email';
    var input = el('input', 'dg__input');
    input.type = 'email'; input.id = id + '-email'; input.name = 'email'; input.required = true;
    input.autocomplete = 'email'; input.setAttribute('inputmode', 'email'); input.setAttribute('autocapitalize', 'off');
    input.spellcheck = false; input.placeholder = 'you@example.com'; input.maxLength = 254;
    var error = el('p', 'dg__error', 'That doesn’t look like an e-mail address.');
    error.id = id + '-error'; error.hidden = true; error.setAttribute('role', 'alert');
    input.setAttribute('aria-describedby', error.id);

    var hp = el('div', 'dg__hp');   // left empty by people; filled in by robots, whose addresses are not sent
    hp.setAttribute('aria-hidden', 'true');
    var trap = el('input');
    trap.type = 'text'; trap.name = 'website'; trap.tabIndex = -1; trap.autocomplete = 'off';
    hp.appendChild(trap);

    if (o.notify) { var had = remembered(); if (had) input.value = had.e; }
    var go = el('button', 'dg__go', o.button || (o.notify ? 'Tell me' : o.tips ? 'Send me the tips' : 'Download'));
    go.type = 'submit';

    var fine = el('p', 'dg__fine', o.notify
      ? 'One e-mail the day it\u2019s out, and now and then news about my tools. Unsubscribe with one click; I never share your address. '
      : o.tips
      ? 'Only about your trial, and now and then news about my tools. Unsubscribe with one click; I never share your address. '
      : 'I use it to follow up on your trial and to send news about my tools now and then. Unsubscribe any time; I never share it. ');
    var a = el('a', '', 'Privacy');
    a.href = '/privacy/#downloads';
    a.target = '_blank';
    fine.appendChild(a);

    [label, input, error, hp, go, fine].forEach(function (n) { f.appendChild(n); });

    input.addEventListener('input', function () {
      if (input.getAttribute('aria-invalid') === 'true' && valid(input.value.trim())) { input.removeAttribute('aria-invalid'); error.hidden = true; }
    });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var email = input.value.trim();
      if (!valid(email)) {
        input.setAttribute('aria-invalid', 'true');
        error.hidden = false;
        input.focus();
        return;
      }
      if (!trap.value) { remember(email); send(o.product, o.notify ? 'Coming soon' : o.file, email, null, o.notify ? 'notify' : ''); }
      if (o.notify) {   // nothing to download: say where the e-mail will go, where the form was
        var ok = el('p', 'dg__text', 'Thanks. I\u2019ll write to you at ' + email + ' the day ' + o.product + ' is out.');
        ok.setAttribute('role', 'status');
        f.textContent = '';
        if (!inline) { var hn = el('h2', 'dg__title', 'You\u2019re on the list'); hn.id = id + '-title'; f.appendChild(hn); }
        f.appendChild(ok);
      }
      if (o.tips) {   // the download is already under way: say thanks where the form was
        var thanks = el('p', 'dg__text', 'Thanks. The first e-mail is on its way to ' + email + '.');
        thanks.setAttribute('role', 'status');
        f.textContent = '';
        if (!inline) { var hd = el('h2', 'dg__title', 'Tips are on their way'); hd.id = id + '-title'; f.appendChild(hd); }
        f.appendChild(thanks);
      }
      done(email);   // in the same click as the button, so a download, a share menu or a mail app may open
    });
    return { form: f, input: input, close: close };
  }

  function supported() { return typeof HTMLDialogElement === 'function' && 'showModal' in HTMLDialogElement.prototype; }

  function dialog(o, done) {
    style();
    var d = el('dialog', 'dg');
    var finished = false;
    var parts = form(o, false, function (email) {
      finished = true;
      if (o.tips || o.notify) { setTimeout(function () { if (d.open) d.close(); }, o.notify ? 3200 : 2200); done(email); return; }
      d.close();
      done(email);
    });
    d.appendChild(parts.form);
    d.setAttribute('aria-labelledby', parts.form.querySelector('.dg__title').id);
    parts.close.addEventListener('click', function () { d.close(); });
    d.addEventListener('click', function (e) { if (e.target === d) d.close(); });   // a click beside the panel
    d.addEventListener('close', function () { d.remove(); });
    document.body.appendChild(d);
    d.showModal();
    parts.input.focus();
    return d;
  }

  /* Ask for the address, then call done(email). With o.mount the form goes into that element instead of a dialog.
     A buyer, a visitor whose address is known, or a browser without <dialog> goes straight on (done(known address or null)). */
  function run(o, done) {
    if (o.href) lastHref = o.href;
    if (bought(o.product)) return done(null);
    var known = remembered();
    if (known) { send(o.product, o.file, known.e); return done(known.e); }
    if (o.after) {   // the download first, then the offer of tips in the page
      /* Once the page has loaded: a download started while the page still loads cancels what it is loading, among it
         the product's Napp script that hands the address on to the trial system (seen live on 1 Dec 2026). */
      var started = false;
      var start = function () { if (started) return; started = true; done(null); offer(o, o.after); };
      if (document.readyState === 'complete') start();
      else { window.addEventListener('load', start); setTimeout(start, 4000); }
      return;
    }
    if (o.mount) {
      style();
      var parts = form(o, true, done);
      o.mount.textContent = '';
      o.mount.appendChild(parts.form);
      return;
    }
    if (!supported()) return done(null);
    dialog(o, done);
  }

  /* The offer of tips by e-mail, once the download is under way: in `mount` if given, otherwise in a dialog. */
  function offer(o, mount) {
    var t = { product: o.product, file: o.file, tips: true, title: o.tipsTitle, text: o.tipsText };
    if (mount) {
      style();
      var parts = form(t, true, function () {});
      mount.textContent = '';
      mount.appendChild(parts.form);
      mount.hidden = false;
      return;
    }
    if (!supported()) return;
    t.title = o.tipsTitle || 'Your download is starting';
    dialog(t, function () {});
  }

  // ------------------------------------------------------------------------------------------------ the links
  function fileOf(a) {
    var f = a.getAttribute('data-gate-file');
    if (f) return f;
    try { return decodeURIComponent(new URL(a.href, location.href).pathname.split('/').pop()); } catch (e) { return ''; }
  }
  // an e-mail link the visitor sends to themselves: their address goes in as the recipient
  function address(a, email) {
    if (!email || !a.hasAttribute('data-gate-mailto')) return;
    if (!/^[^\s?&#%]+@[^\s?&#%]+$/.test(email)) return;
    var href = a.getAttribute('href') || '';
    if (/^mailto:/i.test(href)) a.setAttribute('href', href.replace(/^mailto:[^?]*/i, 'mailto:' + email));
  }

  var passing = null;   // the link let through after the address is in
  window.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('a[data-gate]');
    if (!a || e.button !== 0) return;
    if (passing === a) { passing = null; return; }
    lastHref = a.href || '';
    var o = {
      product: a.getAttribute('data-gate'),
      file: fileOf(a),
      title: a.getAttribute('data-gate-title'),
      text: a.getAttribute('data-gate-text'),
      button: (a.textContent || '').replace(/\s+/g, ' ').trim()
    };
    if (bought(o.product)) return;
    var known = remembered();
    if (known) { send(o.product, o.file, known.e); address(a, known.e); return; }
    if (!supported()) return;
    if (!a.hasAttribute('data-gate-mailto')) {   // a download: it goes now, and the tips are offered a moment later
      setTimeout(function () { offer(o, null); }, 700);
      return;
    }
    // held back before the page's own listeners (statistics, pixel, share menu) see it; they see the click that follows
    e.preventDefault();
    e.stopImmediatePropagation();
    dialog(o, function (email) {
      address(a, email);
      passing = a;
      a.click();
    });
  }, true);

  /* A purchase. Back from Polar's checkout the address carries a one-time session for this buyer
     (customer_session_token). With it the page asks Polar for the buyer's own name and address, once, and files them
     like a download, marked as a purchase: so David can write to those who bought, too. The session is used for this
     one question and kept nowhere. A product's own script hands it over: DownloadGate.buyer('Andrum', session), or,
     if it runs before this file, window.DownloadGateBuyer = { product, session }. */
  var asked = {};
  function buyer(product, session) {
    if (!/^polar_cst_[A-Za-z0-9_-]{10,}$/.test(session || '') || asked[session] || !window.fetch) return;
    asked[session] = 1;
    fetch('https://api.polar.sh/v1/customer-portal/customers/me', { headers: { Authorization: 'Bearer ' + session, Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (c) {
        if (!c || !valid(c.email)) return;
        remember(c.email);
        send(product, '', c.email, { name: c.name });
      })
      .catch(function () {});
  }

  /* A product that is not out yet: the form that asks to be told the day it is. In o.mount if given, otherwise in a
     dialog; false when neither can be shown (the caller's link then does what it would have done). */
  function notify(o) {
    var t = { product: o.product, notify: true, title: o.title, text: o.text, button: o.button };
    if (o.mount) {
      style();
      var parts = form(t, true, function () {});
      o.mount.textContent = '';
      o.mount.appendChild(parts.form);
      o.mount.hidden = false;
      return true;
    }
    if (!supported()) return false;
    dialog(t, function () {});
    return true;
  }
  window.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('a[data-notify]');
    if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    if (notify({ product: a.getAttribute('data-notify'), title: a.getAttribute('data-notify-title') })) e.preventDefault();
  });

  window.DownloadGate = { run: run, remembered: remembered, buyer: buyer, notify: notify };
  if (window.DownloadGateBuyer) buyer(window.DownloadGateBuyer.product, window.DownloadGateBuyer.session);
})();
