/* Pilka's store, in one place, after Sortopus's. The product page (/pilka/), /pilka/buy/ and /pilka/download/ read
   it, and so does Pilka itself: once a day the app reads the version here, and when the store is on sale and the
   version is newer than its own it says so and points at /pilka/download/.
   The prices are shown on the page as they stand here: 99 euros a month, or 990 a year, VAT included, after a free
   week (set 2 Dec 2026; they are David's to change, here and at Polar). Why 99: the tools that do part of what Pilka
   does ask that or more (Bïrch Pro 99 dollars up to 10,000 of spend, Madgicx 45 to 329 by spend, Ryze 89, Triple
   Whale from 219), and none of them counts real sales, runs every platform and writes the trial e-mails in one app.
   The AI costs at most 15 dollars a subscriber a month. The year is ten months' price. Ad spend over 10,000 euros a
   month is a price agreed by e-mail.
   The switch below is on: Pilka is on sale. The buttons are "Try it free for 7 days" (to /pilka/download/) and
   each plan has a button to its checkout. The same words are written in index.html itself, for readers without
   scripts, link previews and crawlers: when a price or a button's words change here, change them there too.
   Switched off, every filled button would be "Tell me when it's on sale" again and the plans' buttons would hide,
   but index.html would still say what it says: turn the store off by putting the earlier index.html back as well.
     monthly.checkout, yearly.checkout   each plan's checkout link at Polar ("Pilka website, €99 by the month" and
                "Pilka website, €990 by the year", made 2 Dec 2026), one product each, so the thank-you page knows
                the plan (&plan=monthly or yearly) and the Meta pixel counts the right amount. Both products give the
                benefit "Pilka licence key"; the key is what the buyer adds in Pilka under Settings, Subscription,
                and Pilka's server checks it with Polar. The 49 and 490 euro products and their two links are the
                earlier price: nobody subscribed to them, and they can be archived.
     download   the signed and notarized app for the Mac (a release asset on GitHub: it is larger than GitHub Pages takes)
     downloadWin  the installer for Windows 10 and 11, 64-bit (the same release). /pilka/download/ offers the file
                for the visitor's computer, with a link to the other one.
     version    the version those links hold; both files are always the same version. Keep it as three numbers in
                quotes: the app reads this line.
   A new version: build it (Pilka's workflow makes both files), put the zip and the installer in a new release
   pilka-<version>, and change `download`, `downloadWin` and `version` here. Pilka on people's computers reads this
   file once a day and tells them.
   1.6.0 (7 Dec 2026): the app is called Pilka (it was sold under another name until now; /bobber/… forwards here, and
   /bobber/store.js tells the earlier versions that 1.6.0 is out). Card first: "Try it free for 7 days" goes to
   /pilka/buy/, each plan's checkout at Polar has a 7-day trial with the card asked for, /pilka/thanks/ shows the key
   and the downloads, and the app asks for the key instead of counting a free week of its own. A new mark, a light
   that never stands behind words, the menu in two groups, and what the platforms say in plain words.
   1.5.0 (2 Dec 2026): a new look and the fisher reshaped, purchases on click campaigns, names read into a title and
   tags, Ask Pilka acts in the app, 7 days free (1.4.1 was never released).
   1.3.1 (1 Dec 2026) follows 1.1.0: shops and products with their own numbers, an AI whose every proposal is tried
   at the platform before it is shown, and the fisher as mascot, logo and icon (1.2.x and 1.3.0 were never released).
   1.1.0 (1 Dec 2026) is the first version on sale, for the Mac and for Windows (1.0.0 was built the same day and
   never released). The price was looked at again for it,
   with the AI's cost now known: at most 15 dollars of AI a subscriber a month, so even the heaviest user leaves about
   20 euros of the 49 after VAT and Polar's fee, and a typical one far more. 49 is what people expect to pay to start
   with an ad tool; the tools that do what Pilka does (several platforms, rules that act, real sales) ask 89 to 129
   dollars. The year is ten months' price. */
window.PILKA_STORE = {
  live: true,
  monthly: { price: '€99', checkout: 'https://buy.polar.sh/polar_cl_KV86ppn9iaBUrsTOF6DbUn4Fqwmk5Fa20u9rn0QZnkL' },
  yearly: { price: '€990', checkout: 'https://buy.polar.sh/polar_cl_bpTc5Fg6XT8ycQDFk7Dwk19sq19GTh07Ex6Qk1QOCH0' },
  download: 'https://github.com/davidhjlindbergab/davidhjalmarlindberg.com/releases/download/pilka-1.6.0/Pilka-1.6.0-mac.zip',
  downloadWin: 'https://github.com/davidhjlindbergab/davidhjalmarlindberg.com/releases/download/pilka-1.6.0/Pilka-1.6.0-windows-setup.exe',
  version: '1.6.0'
};
