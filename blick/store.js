/* Blick's store, in one place. The product pages (/blick/ and the pages under it), /blick/buy/ and /blick/download/ read it.
   The prices are David's (19 Nov 2026): 49 euros a month or 495 a year. They are shown on the page as they stand here.
   Nothing is for sale until `live` is true and the three addresses are filled in: then the product page's buttons become
   Try it free for 7 days, each plan gets a button to its checkout, /blick/buy/ offers the two plans and /blick/download/
   forwards to the app.
     monthly.checkout, yearly.checkout   each plan's checkout link at the store (Polar; each sends the buyer on to
                                         /blick/thanks/?bought={CHECKOUT_ID}, which shows the key)
     download   the signed and notarized app for the Mac (a release asset on GitHub: it is larger than GitHub Pages takes)
     downloadWin  the app for Windows, 64-bit (the same release; /blick/download/ offers it to a visitor on Windows,
                  and to anyone who asks for it there). Empty: Windows is not offered.
     version    the version that link holds
     versionWin the version the Windows link holds, where it is not the Mac's (left out: the same)
   The product pages also read the versions to say what the download has: a part of the app that came with a later
   version than `version` is marked "Coming in 3.7" there, and "New" once `version` is that version (blick.js). */
/* Paused on 1 Dec 2026 (David: "Pausa möjligheten att ladda ner Blick från min sida, kanske ett coming soon istället där
   man får skriva upp sig om man vill veta"): `live` is false, so the pages say Coming soon and ask for an address
   (/download-gate.js, data-notify). The addresses below stay filled in: putting Blick back on sale is `live: true` here
   and the pages' HTML as it was in pull request 68 (see the README). */
/* Card first (7 Dec 2026, David: a card at the checkout, 7 days free, then paid, for everything but Andrum). Blick is
   still paused. It is prepared: the two products at Polar carry a 7-day trial with the card asked for, "Try it free
   for 7 days" leads to /blick/buy/ once `live` is true (blick.js), and /blick/buy/ says how the free week works. When
   Blick goes back on sale, three things are left: /blick/download/ and /blick/terms/ still describe the trial the app
   counts by itself (7 days, no card), /blick/thanks/ should count StartTrial where it counts Purchase (as Ordna's
   does), and the app itself must ask for a key instead of starting a trial of its own (in Blick's source). */
window.BLICK_STORE = {
  live: false,
  monthly: { price: '\u20ac49', checkout: 'https://buy.polar.sh/polar_cl_ckr0X9FwjOHj01flRe8hq6phO5JdZixgoTARB2yzqwe' },
  yearly: { price: '\u20ac495', checkout: 'https://buy.polar.sh/polar_cl_ZSTUFMM4WkBDfQlGgL7B5v69gHi7ND5iS0fOl4U5LT4' },
  download: 'https://github.com/davidhjlindbergab/davidhjalmarlindberg.com/releases/download/blick-3.4.2/Blick-3.4.2-mac.zip',
  downloadWin: 'https://github.com/davidhjlindbergab/davidhjalmarlindberg.com/releases/download/blick-3.4.2/Blick-3.4.2-windows-x64.zip',
  version: '3.4.2',
  versionWin: '3.4.2'
};
