/* Bobber's store, in one place, after Ordna's. The product page (/bobber/) reads it.
   The prices are shown on the page as they stand here: 49 euros a month, or 490 a year (set 1 Dec 2026 against what
   comparable ad tools charge; they are David's to change, here and nowhere else).
   Nothing is for sale until `live` is true and the three addresses are filled in. Until then every filled button is
   "Tell me when it's on sale" (an e-mail link that /stats.js counts as notify) and the prices are headed "On sale soon".
   Live, the buttons become "Try it free for 14 days" and each plan gets a button to its checkout.
     monthly.checkout, yearly.checkout   each plan's checkout link at the store (Polar)
     download   the signed and notarized app for the Mac
     version    the version that link holds
   Before `live` is set to true:
     1. Bobber has to check a subscription and count the 14-day trial the page promises. The app does neither yet.
     2. The download has to be signed with a Developer ID and notarized.
     3. Bobber needs its own terms and privacy pages, linked from the footer here, and the checkout links at Polar.
     4. The page says what Bobber does with Google Ads, YouTube, TikTok, Stripe and Shopify. Those were built against
        the platforms' documentation and tried on stand-ins, and Catches has run with a test address only. Try each on
        a real account first.
     5. Take `noindex` out of index.html and add the page to sitemap.xml and the menus.
     6. Write the on-sale words into index.html itself as well ("On sale soon", "Tell me when it's on sale" and the
        small print): readers without scripts, link previews and most crawlers see only the HTML. */
window.BOBBER_STORE = {
  live: false,
  monthly: { price: '€49', checkout: '' },
  yearly: { price: '€490', checkout: '' },
  download: '',
  version: '2.5.0'
};
