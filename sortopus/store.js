/* Sortopus's store, in one place. The product page (/sortopus/), /sortopus/buy/ and /sortopus/download/ read it.
   The prices are shown on the page as they stand here: 7 euros a month or 49 a year (change them here).
   The pay-once plan (89 euros) was taken off sale on 7 Dec 2026. Keys bought before that keep working: the app and
   the thanks page still know its licence key benefit.
   The pay-once plan was taken off sale on 30 Nov 2026 and put back on 1 Dec 2026, at David's request: most file tools
   are sold once (Hazel, Zush, NameQuick, Cosmos), and a buyer who wants no subscription now has a way to buy.
   `once` is optional: without it the page and /sortopus/buy/ show the two subscriptions only.
   Nothing is for sale until `live` is true and the three addresses are filled in. Until then every filled button is
   "Tell me when it's on sale" and the prices are headed "On sale soon". Live, the buttons become "Try it free for
   14 days", each plan gets a button to its checkout, and /sortopus/buy/ offers the plans.
     monthly.checkout, yearly.checkout, once.checkout   each plan's checkout link at the store (Polar). The pay-once
                product at Polar gives its own licence key benefit ("Sortopus licence key (pay once)"), so that a
                key bought once can be told from a subscriber's.
     download   the signed and notarized app for the Mac (a release asset on GitHub: it is larger than GitHub Pages takes)
     downloadWin  the installer for Windows 10 and 11, 64-bit (the same release; /sortopus/download/ offers it to a visitor
                  on Windows, and to anyone who asks for it there). Empty: Windows is not offered.
     version    the version those links hold
   What had to be so before `live` was set to true, all of it done by 30 Nov 2026:
     1. Sortopus checks a licence and counts a trial (7 days then, 14 from 1.0.0).
     2. The download is signed with a Developer ID and notarized (macos/release.sh in Sortopus's source).
     3. Sortopus has its own terms and privacy pages, linked from the footer here.
   The page itself went public on 29 Nov 2026. On sale from 30 Nov 2026, for Mac and Windows: 0.11.0, the Mac app signed
   and notarized, both with the licence check and the trial on (Polar organisation ced769d5-…), terms at /sortopus/terms/.
   The product page's "Try it free for 14 days" (7 until 1.0.0) goes to /sortopus/download/, which picks the file for the visitor's computer. */
/* 30 Nov 2026, evening: the Mac zip in the GitHub release carried a hidden ._ file beside every file, and macOS called
   the unzipped app damaged. The zip in /ordna/get/ is the same signed and notarized app without them, so `download`
   points there. A zip for the Mac must be made with: ditto -c -k --norsrc --noextattr --keepParent */
/* 0.12.0 (the quieter look, the Sortopus that understands sets of files and orders): both downloads are assets of the
   release ordna-0.12.0 again. Its Mac zip is made by macos/release.sh, which now packs without the ._ files. */
/* 1.0.0 (1 Dec 2026; prepared as 0.13.0, which was never released on its own): the trial is 14 days and ends with what Sortopus did in them; Sortopus online (the Sortopus's smart mode with nothing
   to set up, part of the trial and of the two subscriptions; /sortopus/online.json says where its service is); a generated
   picture or clip is known by what the file says about itself. A key now has to be Sortopus's own: the app carries the two
   benefit ids, "Sortopus licence key" (the subscriptions) and "Sortopus licence key (pay once)".
   Both 1.0.0 downloads are served from /ordna/get/ on this site, as Andrum's are from /andrum/download/ (each is
   under GitHub's 100 MB a file); a GitHub release for them is optional. */
/* 1.1.0 (1 Dec 2026): nobody chooses a project any more (every file decides, and what you are working on is a hint
   Sortopus picks up alone); on a Mac the Sortopus asks on a small card at the edge of the screen, with the answers as
   buttons, and says there what it filed and what its round through the folders found; a group of waiting files says
   where it lies and carries the whole name its files share; "Somewhere else" is a list that drops from the button;
   clips that open on black are shown by a later frame; a new project's kind is guessed from its name. */
/* 1.1.1 (1 Dec 2026): a welcome card once, quiet (an hour, until tomorrow, until woken), the projects in the card. */
/* 1.2.0 (1 Dec 2026): the Sortopus reads by itself first and asks the AI only what it cannot; the AI suggests where hard files belong, and with "Let the AI look" it sees small previews of pictures and clips. */
/* 1.3.0 (never released by itself; all of it is in 1.4.0): send the Sortopus out. An errand through any folder (Documents,
   a drive, the whole home folder), reading only, for extra copies and big forgotten files, with a folder it can keep an
   eye on; a plan for loose files takes any folder; the card's project list can be typed in. */
/* 1.4.0 (Dec 2026): one Clean up page (Rescue and Tidy up were two); the takes of one prompt side by side, with picks, and
   names that say something for generated files and camera files; links read in Final Cut, Logic, Ableton, InDesign and
   Illustrator projects too; a right-click on a file (File this, Why is this here?, Put it back); the card at the edge of
   the screen on Windows; a team's folder rules in the project's own folder (ordna-rules.json); the app says when a newer
   version is out (it asks latest.json, beside this file, once a day, and never installs anything by itself). */
/* 1.5.0 (Dec 2026): Ordna is called Sortopus (David, 8 Dec 2026). The pages moved from /ordna/ to /sortopus/, and every old
   address sends its visitor on. The app kept what programs know it by (its identifier on the Mac, its settings folder),
   so an Ordna that is installed becomes Sortopus with everything as it was. New: a plan for teams (David, 8 Dec 2026:
   "$39, why should it be cheaper than sortio if its better"; Sortio's is 29 dollars a seat): 39 a seat a month and 390
   a year, from three seats. Polar would not let a product be without a price in euros, the shop's own currency, so each
   team product has two prices, 39 euros and 39 US dollars (390 and 390), and Polar's checkout shows the one for where
   the buyer is; in euros the price includes VAT, as the plans for one do. What a team gets: seats on one invoice,
   a team's rules can say how files are named and keep a log of who filed what, one switch that turns the AI off for
   everyone on a computer, an installer that installs without a window, a check of the team's own storage; the card says
   how long a file has waited and can move it to the Trash; a note once a week; before and after, folder by folder.
     team, teamYearly   the team plan: `price` in euros, `usd` in US dollars, and `checkout`, the link at Polar (products
                with seat pricing; the buyer chooses how many seats, three at least). With no `checkout`,
                /sortopus/teams/ offers an e-mail to David in its place. */
window.SORTOPUS_STORE = {
  live: true,
  monthly: { price: '€7', checkout: 'https://buy.polar.sh/polar_cl_I4VPVbASTL4Qt70VU0EbyutqRJpePu3TuogMw21Bt1E' },
  yearly: { price: '€49', checkout: 'https://buy.polar.sh/polar_cl_Ac3P1fJAeMxQaL4VZ98yPGlYUAOIfXcxM2Obt3aQ2Lg' },
  team: { price: '€39', usd: 'US$39', checkout: 'https://buy.polar.sh/polar_cl_2jue23woyPfZ78Wl5TFLAu3QaDDzOzG4TlYS41h3R0H' },
  teamYearly: { price: '€390', usd: 'US$390', checkout: 'https://buy.polar.sh/polar_cl_RMHExLS5cb8nhDAZHBIYyrOTxH6TLpRfPQ8770AUqgW' },
  download: 'https://davidhjalmarlindberg.com/sortopus/get/Sortopus-1.5.0-mac.zip',
  downloadWin: 'https://davidhjalmarlindberg.com/sortopus/get/Sortopus-1.5.0-windows-setup.exe',
  version: '1.5.0',
  sha256: { mac: '2ff13840d0a9c8ed07c753dee606cb05547fdeb519ba6066a45a1d86b145b2ed',
            win: '4cd867753aecdcb3e9221d5992574a2d21d2b65fcd527a3332e0d6e9b4ef3588' }
};
