# Recover davidhjalmarlindberg.com

## Restore and verify a checkout

Use Git, Bash and Node.js 24 on macOS or Linux. Windows contributors can use WSL.
The site serves HTML, CSS, JavaScript and media directly from the repository root.
There is no package install, build, image generator, private runtime or environment file.
For recovery, set `REVIEWED_COMMIT` to the full commit ID you plan to restore.
Omit the `git switch` line to check the default branch.

```bash
git clone https://github.com/davidhjlindbergab/davidhjalmarlindberg.com.git
cd davidhjalmarlindberg.com
git switch --detach "$REVIEWED_COMMIT"
bash .github/verify.sh
```

For routine checks on the current branch run **`bash .github/verify.sh`**.
The read-only portfolio workflow runs the same command for pull requests into
`main`. The command works offline. It checks the custom domain, JavaScript syntax, release
feeds, Andrum installer checksums, local links, image sources, canonical URLs and
the sitemap entries for the portfolio. It checks the 57 Nakãya and 36 The Human
Testament gallery files, image order, four Sauna Ceremony pictures, the film formats,
frame counts and duration, project captions, button spacing and links
to Andrum, Blick and Sortopus. Retired products stay out of the portfolio.
Historical legal disclosures, old stores, tracking code and external services have
separate lifecycles.

For a visual check, serve the repository root with Python 3 if available.

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

Open `http://127.0.0.1:8000/` in a temporary browser profile with requests outside
localhost blocked. Test a narrow phone and a desktop viewport, keyboard navigation,
reduced motion, tap and keyboard pause, portrait rotation, grid resizing on scroll
and focus, project titles and work types, gallery order,
the contact sheet, opening and closing stills,
software selection, the grading slider and back navigation.
Check the destinations of product and contact links without starting a download,
checkout, email, trial or editor publish. Repeat on Safari and Chromium when available.
The offline check cannot establish browser behavior or the health of live services.

## Assets and data

- Keep `CNAME`, `.nojekyll`, the static pages, redirects, public media, fonts and
  their licenses together at the same revision. The site uses the optimized
  WebPs and four silent MP4 files under `img/nakaya/` directly. Verify the AV1
  and H.264 films on a server with byte-range support before release. Check that
  the poster and loop both start at source frame 11. See [design notes](../DESIGN.md)
  for frame numbering. Keep private messages, presentations, source images and videos,
  signing keys, credentials, local profiles and real customer exports out of Git.
- The Andrum binaries named in `andrum/download/SHA256.txt` ship with the checkout.
  Restore both installers with their checksums, andrum/index.html and
  andrum/latest.json at the same revision. The feed contains only the version.
  The Mac disk image is signed and notarized. The Windows setup file is unsigned.
  The six Andrum listening tests require andrum/assets/data/sessions.js, the
  three stereo MP3s under each assets/audio subfolder and both player scripts.
  Restore the CSS and product images alongside them. The 48 kHz recordings
  include a 0.5 second wraparound pad at each end. The playback data has three
  planes of 61 bands. Keep the matching cache versions in the HTML and player.
  No raw voices, project files or account access are needed to serve the demos.
  Check all mixes and the comparison button locally with network access blocked.
  Other product releases and hosted videos may live outside Git. Keep a separate
  release inventory with the original URLs, tags and trusted SHA-256 digests.
  Retrieve a missing external asset from its recorded release and compare
  `shasum -a 256 FILE` with that digest before use. If a digest or original is
  unavailable, flag it for the release owner. A clone alone cannot restore those assets.
- The static portfolio has no database. Git cannot recover the statistics Sheet,
  deployed Apps Script, product backends, checkout and licensing records, or mailing
  data. `stats-collector.gs` contains source only. Keep provider configuration and
  dated backups in an owner-approved destination. With separate authorization, restore
  a provider backup into an isolated environment with outgoing messages and payment
  actions disabled. Check dates, counts and access rules before planning a cutover.
  Do not point a drill at production. This procedure assumes no backup has been verified.

## Release and rollback

GitHub Pages publishes the root of `main` to `davidhjalmarlindberg.com`.
Check the current Pages source, DNS, custom domain and HTTPS settings before release.
The web editor can write directly to `main`. The `merge-claude.yml` workflow can
merge ready same-repository `claude/*` pull requests and request a Pages build.
For recovery, use a separate branch outside that prefix, fetch current history
and preserve concurrent changes. Keep verification and publication separate.

Before publishing with approval, review `git diff --cached --name-status` and
`git diff --cached`, record the previous deployed commit, and verify the proposed
commit in a clean checkout. Review applicable checks. After an approved release,
check Pages status and the affected public routes. If a regression occurs, prepare
a reviewed revert on a fresh branch from current `main`, rerun the same checks and
publish through the normal approval process. Preserve later editor changes. Restore
DNS, external assets or provider data separately only if those resources changed.
