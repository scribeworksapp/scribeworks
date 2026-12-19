# ScribeWorks brand

The logo, icons and colours for every ScribeWorks surface: the web app, the phone app, the docs site and the landing page. Start here for any task that adds an icon or a logo. For colours and how to use them, read [`design/README.md`](../README.md). They were decided on SCR-13 (D1 to D4, 2026-12-05). The options that were turned down are in [`exploration/round-1.html`](exploration/round-1.html).

![Overview: lockups, icons and tokens in light and dark](overview.png)

## The idea

The concept is called Rubric. Medieval scribes painted headings and the first capital of a page in red ink, and that red is the *rubric*. Red is also the colour of a recording light. The mark is an illuminated serif S on a vermilion square, with a short waveform under it, for a scribe that writes down what it hears.

| Decision | Answer |
|---|---|
| D1 Logo | The Rubric initial: Fraunces Bold S, waveform underneath, on a rounded square |
| D2 Palette | Rubric: warm paper and ink, one vermilion signal colour |
| D3 Wordmark | Inter Bold, `Scribe` in ink and `Works` in ink at 62% |
| D4 Theme | The web app follows the system, light and dark. The phone app already does (`userInterfaceStyle: automatic`) |

## Files

| File | Use it for |
|---|---|
| `logo/mark.svg` | The mark on light grounds: vermilion square, S knocked out in paper |
| `logo/mark-dark.svg` | The mark on dark grounds: the brighter dark-mode signal, S in the dark ground |
| `logo/mark-mono.svg` | One colour (`currentColor`), S knocked out. Inline SVG, print, stamps |
| `logo/favicon.svg` | The web app's `public/favicon.svg` (same drawing as `mark.svg`) |
| `logo/lockup-light.svg`, `logo/lockup-dark.svg` | Mark plus wordmark, for headers, the docs site and README banners |
| `logo/app-icon.svg` | Full-bleed square (no rounding; iOS and Android round it) |
| `logo/adaptive-icon-foreground.svg` | Android adaptive icon foreground: transparent, content inside the 66/108 safe zone |
| `png/app-icon-1024.png` | Expo `icon` (iOS and the store listings) |
| `png/adaptive-icon-foreground-1024.png` | Expo `android.adaptiveIcon.foregroundImage`, with `backgroundColor` `#c8401e` |
| `png/splash-icon-1024.png`, `png/splash-icon-dark-1024.png` | `expo-splash-screen` image: light on `#faf7f2`, dark on `#151210` |
| `png/apple-touch-icon-180.png`, `png/icon-192.png`, `png/icon-512.png` | Web app `<link rel="apple-touch-icon">` and a web manifest |
| `png/favicon-32.png`, `png/favicon-16.png` | Fallback favicons where SVG is not supported |
| `png/lockup-*-104h.png` | The lockups as 2× PNGs (52 px tall on screen) for places that won't take SVG |
| `png/app-icon-{48,64,96,120,128,256,500}.png` | The app icon at standard sizes for other sites: 120 for the Google OAuth consent screen, 500 for GitHub, Slack and other avatars, the rest for integrations and extension stores |
| `png/favicon.ico` | 16, 32 and 48 px in one file, for anything that asks for `/favicon.ico` |
| `png/social-card-1200x630.png`, `png/social-card-dark-1200x630.png` | Link previews (`og:image`, X, Slack, LinkedIn): the lockup centred on `ground` |
| `tokens.json` | The source of truth for colour, with light and dark values for every token, and for the fonts and sizes both themes share |
| `tokens.css` | Generated from `tokens.json`: plain CSS custom properties on `:root`, with dark following the system or forced with `data-theme` |
| `overview.png` | The picture above |
| `build/` | `build.py` regenerates everything above from `tokens.json` (see Rebuilding) |
| [`youtube/`](youtube/) | The YouTube channel: profile picture, banner, thumbnails, end screen and channel text, with its own `render.mjs` |

Every SVG is plain paths with the text outlined, so none of them needs a font installed.

## Colour

The palette, the rules for using it and the contrast table are in [`design/README.md`](../README.md). The values come from `tokens.json` in this folder.

## Logo

- Clear space: a quarter of the square's width on every side. Nothing else goes inside it.
- Minimum size: the mark is 16 px (favicon) and the lockup is 20 px tall. Below 24 px the waveform reads as a texture, which is fine.
- Which file: `mark.svg` / `lockup-light.svg` on `ground`, `panel` and other light grounds; `mark-dark.svg` / `lockup-dark.svg` on dark grounds. The app icon is the same in both themes: full-bleed light `signal` with a white S.
- Don't set the S in another font, recolour the square outside the palette, put the S on its own without the square (except the app icon, where the tile is the square), stretch it, or add effects such as shadows, gradients or outlines.
- The wordmark is always one word, `ScribeWorks`, with a capital W. The two-tone version (`Works` at 62%) is only for the lockup; in running text the name is plain.

## Type

The apps use Noto Sans, bundled with each one. Inter appears only in the wordmark and Fraunces only in the S, both outlined, so neither ships as a font. The YouTube headlines in [`youtube/`](youtube/) are Inter too, and they are only ever images.

## Not done yet

- Web app: the apple-touch icon.
- Docs site (`scribeworksapp/docs`, Starlight): logo, favicon and accent colours.

## Rebuilding

Change colours in `tokens.json`, then regenerate:

```bash
uv venv /tmp/brand-venv && VIRTUAL_ENV=/tmp/brand-venv uv pip install -r design/brand/build/requirements.txt
/tmp/brand-venv/bin/python -I design/brand/build/build.py --fonts /tmp/brand-fonts
```

The script downloads Fraunces and Inter (both SIL Open Font License 1.1, from github.com/google/fonts) into `--fonts` once, outlines the S and the wordmark, writes `logo/`, `png/`, `tokens.css` and `overview.png`, and prints the contrast table to paste into [`design/README.md`](../README.md). The apps keep their own copies of the colours, so change those too: `src/ScribeWorks.Client/src/styles/tokens.css` and `src/ScribeWorks.Mobile/src/theme/tokens.ts`. The mark's geometry (S size and baseline, the waveform's points) is at the top of `build.py`.
