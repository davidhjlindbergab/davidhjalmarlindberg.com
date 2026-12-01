/* Bobber's store, in one place, after Ordna's. The product page (/bobber/), /bobber/buy/ and /bobber/download/ read
   it, and so does Bobber itself: once a day the app reads the version here, and when the store is on sale and the
   version is newer than its own it says so and points at /bobber/download/.
   The prices are shown on the page as they stand here: 49 euros a month, or 490 a year, VAT included (set 1 Dec 2026
   against what comparable ad tools charge; they are David's to change, here and at Polar).
   Nothing is for sale until the switch below is on. Until then every filled button is "Tell me when it's on sale"
   (an e-mail link that /stats.js counts as notify) and the prices are headed "On sale soon". On sale, the buttons
   become "Try it free for 14 days" (to /bobber/download/) and each plan gets a button to its checkout.
     monthly.checkout, yearly.checkout   each plan's checkout link at Polar. Either link lets the buyer switch plan
                at checkout. Both products give the benefit "Bobber licence key"; the key is what the buyer adds
                in Bobber under Settings, Subscription, and Bobber's server checks it with Polar.
     download   the signed and notarized app for the Mac (a release asset on GitHub: it is larger than GitHub Pages takes)
     version    the version that link holds. Keep it as three numbers in quotes: the app reads this line.
   Done on 1 Dec 2026: Bobber 2.7.0 counts the 14-day trial and checks the subscription; the download is signed with
   the Developer ID and notarized; the licence agreement and privacy pages are at /bobber/terms/ and /bobber/privacy/;
   the two products and their checkout links exist at Polar.
   Before the switch is turned on:
     1. Buy Bobber once for real (a discount code of 100 % will do) and add the key in Bobber, to see the whole way
        from checkout to a subscribed app with real money's rails under it.
     2. The page says what Bobber does with Google Ads, YouTube, TikTok, Stripe and Shopify. Those were built against
        the platforms' documentation and tried on stand-ins, and Catches has run with a test address only. Try each on
        a real account.
     3. Publish the draft release bobber-2.7.0 in this repository (it holds the download), so that `download` answers.
     4. Take `noindex` out of index.html, terms/ and privacy/, add the page to sitemap.xml and the menus, and write the
        on-sale words into index.html itself as well ("On sale soon", "Tell me when it's on sale" and the small
        print): readers without scripts, link previews and most crawlers see only the HTML. */
window.BOBBER_STORE = {
  live: false,
  monthly: { price: '€49', checkout: 'https://buy.polar.sh/polar_cl_PU6L7exBxTtHqDNm6uu6qxb2Kbzcc10ABL8zE3ZroMX' },
  yearly: { price: '€490', checkout: 'https://buy.polar.sh/polar_cl_RuyawdgpJnHod8dhNGNbNKBTcKoERh85mjdFv499kyI' },
  download: 'https://github.com/davidhjlindbergab/davidhjalmarlindberg.com/releases/download/bobber-2.7.0/Bobber-2.7.0-mac.zip',
  version: '2.7.0'
};
