# David Hjalmar Lindberg · Portfolio

## Opening and typography

“I create worlds.” sits low on the left over the supplied film. “Creative Director | Filmmaker”
sits on the right, aligned with the last baseline of the title at all sizes.
Keep the face clear and leave the opening free of badges and player chrome.
Use white type with a dark overlay behind it. The only identity in the header
is David’s name. The small browser and touch icons use his initial.

Set the portfolio in Geist and reserve Instrument Serif italic for “worlds.”
Serve both fonts locally. The film is a button with a keyboard focus treatment.
Tap or click to pause, or focus it and press Space. Respect reduced motion,
data saver and visibility changes. Show a still before playback and without JS.
Use the portrait version up to a 4:5 viewport ratio. The browser selects one
MP4, preferring AV1 with H.264 as a fallback. All four silent files share the
same timeline so rotation can preserve the playback position.

The original is a 900-frame 3840 × 2160 SDR film at 60 fps. For every web copy,
apply FFmpeg's `trim=start_frame=10,setpts=PTS-STARTPTS` before scaling. This
leaves 890 frames at 60 fps, starting with source frame 11 on every loop.
The WebP poster also shows frame 11. Scale to 1920 × 1080 for wide screens.
For portrait, apply `crop=1728:2160:1396-23*t:0` first, then scale to 864 × 1080.
Use Lanczos, 8-bit 4:2:0 and MP4 fast start. The AV1 exports use SVT-AV1
at CRF 31 and the H.264 exports use x264 at CRF 22. Leave out audio and metadata.

## Maintaining the portfolio

The checked-in HTML is the source. Keep the common header and footer consistent
on the home, nine project, software, privacy and 404 pages.

1. Keep the project links in `.catalogue`. Display the title and a smaller
   work type on each image. The grid follows the film directly. In `startCatalogue`
   each array in the phone or desktop layout sets a row’s initial proportions.
   Keep each row at 100 in total and preserve the HTML order. Widths respond to
   scroll, hover and keyboard focus. Reduced motion keeps the same grid at rest.
2. On Nakãya describe the process, participation and trailer. Keep both Nakãya
   and The Human Testament sequences untitled, with descriptive alt text and
   similar images side by side. Keep the section IDs for old links.
3. Link directly to each full-size WebP. Use two-digit filenames. The 416-pixel
   `data-thumb` images serve the overview and the viewer strip. Update gallery
   counts and the expected order in `.github/verify.mjs` together.
4. Links like `/nakaya/#frame-35` use the file number. The new cover is 57,
   followed by 01–56. The viewer counter shows the position in that order.
   Back closes the viewer. Keep file numbers stable when changing the order.
5. The three software links use the same fragments as the product sections.
   The comparison on `/software/#blick-about` uses the same shot before and after
   grading. Replace the pair together, keeping dimensions and framing identical.
   Keep the product buttons separate from the header Contact link. Use clean
   links to Blick without campaign tags.
6. Run `bash .github/verify.sh` and check keyboard, touch, reduced motion, gallery
   order, long titles, software, the contact links and history at phone and desktop sizes.

## Asset sources

The 57 Nakãya stills, 36 The Human Testament stills, four Sauna Ceremony images
and homepage film are web versions of David’s supplied work. The Nakãya card
uses frame 10, the gold-patterned portrait. The project opener uses frame 57. The social
image is a crop of frame 01. Keep private masters, messages and the presentation
outside Git. The ceremony schedule goes to the venue’s general calendar.

The Andrum image and icon come from [its product assets](andrum/assets/img/).
The [Blick](https://blickcolor.com/) images are the Film workspace, the
Wildfire pair and its [eye icon](https://blickcolor.com/assets/mono-touch.png).
[Sortopus](https://sortopus.com/) supplied the review screen, mascot and
[app icon](https://sortopus.com/assets/icon.png?v=188) from its v188 site.
Copies are in `img/software/`.

[Geist](fonts/Geist-OFL.txt), [Instrument Serif](fonts/Instrument-Serif-OFL.txt)
and [Inter](fonts/OFL.txt) use the SIL Open Font License.
[Lucide](https://github.com/lucide-icons/lucide/tree/0.468.0/icons) provides the
[licensed navigation icons](img/icons/LICENSE).

## Design references

The display typography and photographic scale draw on [Atmos](https://atmos.earth/)
and [Santal](https://santalarch.com/) from [Lapa Ninja](https://www.lapa.ninja/)
and [Curated](https://curated.design/). For typography and hierarchy see
[Jorge Martínez](https://www.outsidework.design/), the [Joel Meshak portfolio](https://curated.design/sites/s/249518/),
[Google Design](https://design.google/) and [Apple](https://www.apple.com/).
[Dark Design](https://www.dark.design/) informed the treatment of dark surfaces.
[UI Archives](https://www.uiarchives.com/designs/genie-effect-image-gallery) and
[Design Spells](https://designspells.com/) informed the image interactions.
[Mac App Index](https://macappindex.com/), [Snaps](https://snaps.design/browse/desktop/apps)
and [Macapp Supply](https://macapp.supply/latest) informed the product selector.
No third-party gallery previews appear in the portfolio.
