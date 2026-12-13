# ScribeWorks store images

The images exported from `store/assets/<set>/asset.html` are the listing's screenshots, Play icon and Play feature
graphic. The text lives in `store/ios` and `store/android`. `store/stage_images.py` and `store/check_listing.py`
check the listing, and `store/push_listing.sh` pushes it.

## Redrawing the images

```bash
(cd src && pnpm install --frozen-lockfile)
node store/assets/export.mjs            # every set; or name sets: node store/assets/export.mjs ios-6.9
```

Each `asset.html` draws its images from the brand tokens. `_shared/common.css` copies them, light and dark, from
`design/brand/tokens.css`. The screens are drawn once, in `_shared/screens.js` and `_shared/screens.css`, in the
mock-ups' own CSS pixels on a 340 x 736 phone. Each set's page only sets the image size and the phone's width and
position, and `SW.fit()` zooms the phone to that width. Text is in Noto Sans, the web app's font, loaded from
`src/ScribeWorks.Client/node_modules/@fontsource/noto-sans`. The logo and icon are the SVGs in `design/brand/logo`.
The export blocks every non-file request, so it needs no network.

`export.mjs` writes `export/<set>/<n>-<screen>.png`. It fails if a page draws the wrong number of images, or if an
image's drawn or exported size is not exactly the size in the table below. It writes nothing outside `export/`.
Commit the PNGs.

## Sets and sizes

| Set | Size | Images |
|---|---|---|
| `ios-6.9` | 1320 x 2868 | 5 screenshots |
| `ios-6.5` | 1284 x 2778 | 5 screenshots |
| `ios-6.3` | 1206 x 2622 | 5 screenshots |
| `android-phone` | 1080 x 1920 | 5 screenshots |
| `android-icon` | 512 x 512 | Play icon |
| `android-feature` | 1024 x 500 | Play feature graphic |

## Captions (in upload order)

1. `1-recordings`: Every recording in one list. From the phone's mic or shared in from any app.
2. `2-record`: Record with one tap. A level meter shows it is listening.
3. `3-transcript`: Transcribed on your phone. Then kept on your own server.
4. `4-speakers`: See who said what. Speakers are found for you; name them once.
5. `5-sign-in`: Your server, your data. Sign in to your own ScribeWorks server.

## Limits

| Field | Limit |
|---|---|
| App Store name, subtitle | 30 |
| App Store keywords | 100 (comma separated, no spaces) |
| App Store promotional text | 170 |
| App Store description | 4000 |
| Play title | 30 |
| Play short description | 80 |
| Play full description | 4000 |
| Play changelog | 500 |

Text files have no trailing newline, and no line ends in a space.

## Decisions

- Honest copy. The images show only what is on `main`: recording with the phone's mic, importing or sharing in an
  audio file, transcription on the phone, upload to your own server, speakers found on the server that you name,
  and sign-in to your own server. They don't show the lock-screen card or live transcription.
- No recorder brand anywhere. The only sources drawn are `Phone` (the mic), `Files` (imported) and `Shared` (shared
  in from another app). There is no device card, no device chip and no device name. The recordings screen is the
  SCR-2 P2 mock-up without its nearby-device card.
- Drawn, not shot. The screenshots are HTML drawn from the SCR-2 v1 mock-ups (P2 recordings, P3 record, P4 a
  recording, P1 sign in) and the SCR-5 mock-up (P10, a recording with speakers), with neutral sample data: a weekly
  team sync, a customer call, a voice memo and a lecture, with first names only. Times follow the app: m:ss on
  transcript lines (h:mm:ss over an hour) and HH:MM:SS on speaker turns.
- No `app-icon` set. The app's icons and splash come from `design/brand` and stay as they are. The Play icon is
  `design/brand/logo/app-icon.svg` drawn at 512, and Play rounds its corners.
- No foldable or tablet sets, since `supportsTablet` is false. One locale (`en-US`), so `MIRROR_LOCALES` in
  `stage_images.py` stays empty.
- Themes: screens 1, 2, 3 and 5 are light, and screen 4 (speakers) is dark. Every image sits on the dark brand ground
  with a soft glow of the signal colour.
- The feature graphic is the dark lockup, the headline "Every recording in one list", the line "Transcribed on your
  phone, kept on your own server." and the top of the transcript screen.
