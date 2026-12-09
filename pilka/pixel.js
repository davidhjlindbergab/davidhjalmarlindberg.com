/* Pilka on davidhjalmarlindberg.com: the cookie choice and the Meta pixel, the same pixel and the same question as the
   Andrum and Sortopus pages (andrum/assets/js/pixel.js, sortopus/pixel.js). The pixel loads only after a visitor accepts it,
   and the answer is shared with those pages: one site, one question.
   Events: PageView on every Pilka page that carries this file; ViewContent on the product page (body[data-bb-product]);
   InitiateCheckout when a visitor opens a plan's checkout at Polar (content_category: monthly or yearly, with the
   plan's price); StartTrial on /pilka/thanks/, where Polar's checkout sends a visitor back with the 7 free days begun
   and the card given (card first, from 1.6: the checkout's id as the event id, so a trial is counted once, and the
   plan's price as its value). The first payment comes a week later and no page sees it: Pilka itself can send real
   purchases to the pixel (Settings, Send purchases to Meta). The app sends nothing to Meta from these pages. */
(function () {
  'use strict';
  var PIXEL_ID = '4475247569405091';   // the dataset named davidhjalmarlindberg.com in the David HJ Lindberg AB business portfolio. Empty: no banner, no pixel.
  var KEY = 'colobri.cookies';         // 'yes' or 'no', kept in this browser: the key the Andrum and Sortopus pages use too

  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function put(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* (private window: asked again next time) */ } }
  function store() { return window.PILKA_STORE || {}; }
  function euros(price) { var n = parseFloat(String(price || '').replace(/[^0-9.,]/g, '').replace(',', '.')); return isFinite(n) ? n : undefined; }

  var queue = [], loaded = false;
  function load() {
    if (loaded || !PIXEL_ID) return;
    loaded = true;
    /* Meta's pixel base code */
    !function (f, b, e, v, n, t, s) { if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); }; if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = []; t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s); }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
    window.fbq('init', PIXEL_ID);
    window.fbq('track', 'PageView');
    for (var i = 0; i < queue.length; i++) send(queue[i][0], queue[i][1], queue[i][2]);
    queue = [];
  }
  function send(name, params, options) {
    if (options) window.fbq('track', name, params || {}, options); else window.fbq('track', name, params || {});
  }
  /** count an event: at once if the visitor accepted, held until they choose if they have not, never if they declined.
      options: Meta's fourth argument, e.g. { eventID: the checkout's id } so an order is counted once */
  function track(name, params, options) {
    if (!PIXEL_ID) return;
    var c = get(KEY);
    if (c === 'yes') { load(); send(name, params, options); }
    else if (c == null) queue.push([name, params || {}, options]);
  }
  window.pilkaPixel = track;   // (the download page: StartTrial; the thank-you page: Purchase)

  // ------------------------------------------------------------------------------------------------ the banner, in Pilka's look
  var css = '.bbc{position:fixed;z-index:2147483000;left:max(16px,env(safe-area-inset-left,0px));right:max(16px,env(safe-area-inset-right,0px));bottom:calc(16px + env(safe-area-inset-bottom,0px));max-width:470px;padding:20px 22px;border-radius:18px;background:rgba(11,18,48,.94);-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);border:1px solid rgba(150,170,255,.22);box-shadow:0 24px 60px rgba(0,0,0,.6);color:#aab4d4;font:400 14px/1.5 -apple-system,BlinkMacSystemFont,"Inter","Helvetica Neue",Arial,sans-serif;letter-spacing:-.01em;-webkit-font-smoothing:antialiased}'
    + '.bbc p{margin:0;text-wrap:pretty}.bbc strong{color:#f1f5ff;font-weight:600}.bbc a{color:#f1f5ff;text-underline-offset:3px}'
    + '@media (min-width:900px){.bbc{left:auto;width:470px}}'
    + '.bbc__btns{display:flex;gap:10px;margin-top:16px}'
    + '.bbc button{flex:1 1 0;min-height:44px;padding:0 18px;border-radius:999px;border:1px solid rgba(150,170,255,.3);background:transparent;color:#f1f5ff;font:inherit;font-size:15px;font-weight:600;cursor:pointer;transition:filter .2s ease,border-color .2s ease}'
    + '.bbc button[data-v="yes"]{background:#f1f5ff;border-color:#f1f5ff;color:#03050b}'
    + '.bbc button:hover{border-color:#8fb1ff;filter:brightness(1.06)}.bbc button:focus-visible,.bbc a:focus-visible{outline:2.5px solid #8fb1ff;outline-offset:3px}'
    + '[data-bb-cookies]{background:none;border:0;padding:0;margin:0;color:var(--body,#aab4d4);font:inherit;letter-spacing:inherit;cursor:pointer}[data-bb-cookies]:hover{color:var(--ink,#f1f5ff)}'
    + '@media (prefers-reduced-motion:reduce){.bbc button{transition:none}}';
  function style() {
    if (document.getElementById('bbc-css')) return;
    var st = document.createElement('style'); st.id = 'bbc-css'; st.textContent = css; document.head.appendChild(st);
  }
  var box = null;
  function close() { if (box) { box.remove(); box = null; } }
  function forgetMeta() {   // (a visitor who takes back their yes: Meta's cookies go, and the page reloads without the pixel)
    var host = location.hostname.replace(/^www\./, ''), names = ['_fbp', '_fbc'];
    for (var i = 0; i < names.length; i++) {
      document.cookie = names[i] + '=; Max-Age=0; path=/';
      document.cookie = names[i] + '=; Max-Age=0; path=/; domain=.' + host;
    }
  }
  function choose(v) {
    var was = get(KEY);
    put(KEY, v);
    close();
    if (v === 'yes') { load(); return; }
    queue = [];
    if (was === 'yes') { forgetMeta(); location.reload(); }
  }
  function ask() {
    if (box || !PIXEL_ID) return;
    style();
    box = document.createElement('section');
    box.className = 'bbc';
    box.setAttribute('aria-label', 'Cookies');
    box.innerHTML = '<p><strong>May we use a Meta pixel?</strong> It shows us which of our Instagram and Facebook ads bring people here, and it lets Meta set cookies. Nothing is sent unless you accept. <a href="/privacy/#cookies">Read more</a></p>'
      + '<div class="bbc__btns"><button type="button" data-v="no">Decline</button><button type="button" data-v="yes">Accept</button></div>';
    box.addEventListener('click', function (e) { var b = e.target.closest('button[data-v]'); if (b) choose(b.getAttribute('data-v')); });
    document.body.appendChild(box);
  }

  // ------------------------------------------------------------------------------------------------ what the pages count
  function plan(href) {   // which plan a checkout link opens, and its price
    var s = store(), names = ['monthly', 'yearly'];
    for (var i = 0; i < names.length; i++) {
      var p = s[names[i]];
      if (p && p.checkout && href.indexOf(p.checkout) === 0) return { content_name: 'Pilka', content_category: names[i], value: euros(p.price), currency: 'EUR' };
    }
    return { content_name: 'Pilka' };
  }
  function ready() {
    if (!PIXEL_ID) return;
    style();
    var links = document.querySelectorAll('[data-bb-cookies]');   // "Cookie settings" in the footer
    for (var i = 0; i < links.length; i++) {
      links[i].hidden = false;
      links[i].addEventListener('click', function (e) { e.preventDefault(); close(); ask(); var b = box && box.querySelector('button'); if (b) b.focus(); });
    }
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href]');
      if (!a) return;
      var href = a.href || '';
      if (!/^https:\/\/(buy\.)?polar\.sh\//.test(href)) return;
      track('InitiateCheckout', plan(href));
      // a moment for the count to go before the page does (only when it is sent, and only for a plain click)
      if (get(KEY) === 'yes' && !e.defaultPrevented && e.button === 0 && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) && a.target !== '_blank') {
        e.preventDefault();
        setTimeout(function () { location.href = href; }, 350);
      }
    });
    if (document.body.hasAttribute('data-bb-product')) {
      var m = store().monthly;
      track('ViewContent', { content_name: 'Pilka', content_type: 'product', value: euros(m && m.price), currency: 'EUR' });
    }
    var c = get(KEY);
    if (c === 'yes') load(); else if (c == null) ask();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
})();
