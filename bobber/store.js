/* Bobber's store, in one place, after Ordna's. The product page (/bobber/), /bobber/buy/ and /bobber/download/ read
   it, and so does Bobber itself: once a day the app reads the version here, and when the store is on sale and the
   version is newer than its own it says so and points at /bobber/download/.
   The prices are shown on the page as they stand here: 49 euros a month, or 490 a year, VAT included (set 1 Dec 2026
   against what comparable ad tools charge; they are David's to change, here and at Polar).
   The switch below is on: Bobber is on sale. The buttons are "Try it free for 14 days" (to /bobber/download/) and
   each plan has a button to its checkout. The same words are written in index.html itself, for readers without
   scripts, link previews and crawlers: when a price or a button's words change here, change them there too.
   Switched off, every filled button would be "Tell me when it's on sale" again and the plans' buttons would hide,
   but index.html would still say what it says: turn the store off by putting the earlier index.html back as well.
     monthly.checkout, yearly.checkout   each plan's checkout link at Polar. Either link lets the buyer switch plan
                at checkout. Both products give the benefit "Bobber licence key"; the key is what the buyer adds
                in Bobber under Settings, Subscription, and Bobber's server checks it with Polar.
     download   the signed and notarized app for the Mac (a release asset on GitHub: it is larger than GitHub Pages takes)
     downloadWin  the installer for Windows 10 and 11, 64-bit (the same release). /bobber/download/ offers the file
                for the visitor's computer, with a link to the other one.
     version    the version those links hold; both files are always the same version. Keep it as three numbers in
                quotes: the app reads this line.
   A new version: build it (Bobber's workflow makes both files), put the zip and the installer in a new release
   bobber-<version>, and change `download`, `downloadWin` and `version` here. Bobber on people's computers reads this
   file once a day and tells them.
   1.3.1 (1 Dec 2026) follows 1.1.0: shops and products with their own numbers, an AI whose every proposal is tried
   at the platform before it is shown, and the fisher as mascot, logo and icon (1.2.x and 1.3.0 were never released).
   1.1.0 (1 Dec 2026) is the first version on sale, for the Mac and for Windows (1.0.0 was built the same day and
   never released). The price was looked at again for it,
   with the AI's cost now known: at most 15 dollars of AI a subscriber a month, so even the heaviest user leaves about
   20 euros of the 49 after VAT and Polar's fee, and a typical one far more. 49 is what people expect to pay to start
   with an ad tool; the tools that do what Bobber does (several platforms, rules that act, real sales) ask 89 to 129
   dollars. The year is ten months' price. */
window.BOBBER_STORE = {
  live: true,
  monthly: { price: '€49', checkout: 'https://buy.polar.sh/polar_cl_PU6L7exBxTtHqDNm6uu6qxb2Kbzcc10ABL8zE3ZroMX' },
  yearly: { price: '€490', checkout: 'https://buy.polar.sh/polar_cl_RuyawdgpJnHod8dhNGNbNKBTcKoERh85mjdFv499kyI' },
  download: 'https://github.com/davidhjlindbergab/davidhjalmarlindberg.com/releases/download/bobber-1.3.1/Bobber-1.3.1-mac.zip',
  downloadWin: 'https://github.com/davidhjlindbergab/davidhjalmarlindberg.com/releases/download/bobber-1.3.1/Bobber-1.3.1-windows-setup.exe',
  version: '1.3.1'
};
