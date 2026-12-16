/* Daily product totals for the portfolio pages. A request is never
   evidence of a complete transfer, an install, a trial or an order. */
(function () {
  'use strict';
  if (location.origin !== 'https://davidhjalmarlindberg.com' || window.top !== window.self) return;
  if (/[?&]stats=(off|test)(&|$)/.test(location.search)) return;
  try { if (localStorage.getItem('davidhjalmarlindberg.stats.off') === '1') return; } catch (_) {}
  if (navigator.globalPrivacyControl || navigator.doNotTrack === '1' || navigator.webdriver ||
      /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|facebookexternalhit|embedly/i.test(navigator.userAgent)) return;
  var page = location.pathname.replace(/\/index\.html$/, '/');
  var blick = page === '/blick/download/';
  if (!blick && !['/sortopus/', '/sortopus/download/', '/sortopus/thanks/'].includes(page)) return;

  function count(kind) {
    // A fresh receipt per event, reused only if that event needs a retry.
    try {
      var body = JSON.stringify({ id: crypto.randomUUID(), product: blick ? 'blick' : 'sortopus', kind: kind });
      function send() {
        return fetch('https://pilkoo.com/api/portfolio-events', {
          method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true, body: body
        });
      }
      send().catch(send).catch(function () {});
    } catch (_) {}
  }

  if (blick || page === '/sortopus/') count('view');
  if (page === '/sortopus/download/') {
    function report() {
      var os = window.sortopusFileRequested;
      window.sortopusFileRequested = null;
      if (os === 'windows' || os === 'mac') count(os);
    }
    document.addEventListener('sortopus-file-request', report);
    report();
  } else if (blick || page === '/sortopus/thanks/') {
    document.addEventListener('click', function (e) {
      if (!e.isTrusted) return;
      var a = e.target.closest('a[href]');
      if (!a) return;
      if (blick && a.origin === 'https://github.com' &&
          a.pathname.startsWith('/davidhjlindbergab/davidhjalmarlindberg.com/releases/download/blick-')) {
        if (/-Mac\.zip$/i.test(a.pathname)) count('mac');
        if (/-Windows-x64\.zip$/i.test(a.pathname)) count('windows');
      } else if (!blick && a.origin === location.origin && a.pathname.startsWith('/sortopus/get/')) {
        if (a.id === 'dl-mac') count('mac');
        if (a.id === 'dl-win') count('windows');
      }
    }, true);
  }
})();
