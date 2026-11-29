/* Ordna's store, in one place. The product page (/ordna/) and /ordna/buy/ read it.
   The prices are shown on the page as they stand here: 39 euros a year, or 89 once (set 29 Nov 2026; change them here).
   Nothing is for sale until `live` is true and the three addresses are filled in. Until then every filled button is
   "Tell me when it's on sale" and the prices are headed "On sale soon". Live, the buttons become "Try it free for
   7 days", each plan gets a button to its checkout, and /ordna/buy/ offers the two plans.
     yearly.checkout, once.checkout   each plan's checkout link at the store (Polar)
     download   the signed and notarized app for the Mac (a release asset on GitHub: it is larger than GitHub Pages takes)
     version    the version that link holds
   Before `live` is set to true:
     1. Ordna has to check a licence and count a 7-day trial. The app does neither yet; the page promises both once live.
     2. The download has to be signed with a Developer ID and notarized (macos/release.sh in Ordna's source).
     3. Ordna needs its own terms and privacy pages, linked from the footer here.
   The page itself went public on 29 Nov 2026 (in the menu and the sitemap), with the store still switched off. */
window.ORDNA_STORE = {
  live: false,
  yearly: { price: '€39', checkout: '' },
  once: { price: '€89', checkout: '' },
  download: '',
  version: '0.9.10'
};
