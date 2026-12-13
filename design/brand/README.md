# ScribeWorks brand

The logo, icons and colours for every ScribeWorks surface: the web app, the phone app, the docs site and the landing page. Start here for any task that adds a colour, an icon or a logo. They were decided on SCR-13 (D1 to D4, 2026-12-05). The options that were turned down are in [`exploration/round-1.html`](exploration/round-1.html).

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
| `tokens.json` | The source of truth for colour, with light and dark values for every token |
| `tokens.css` | Generated from `tokens.json`: a Tailwind v4 `@theme` block (light) and a `prefers-color-scheme: dark` override |
| `overview.png` | The picture above |
| `build/` | `build.py` regenerates everything above from `tokens.json` (see Rebuilding) |
| [`youtube/`](youtube/) | The YouTube channel: profile picture, banner, thumbnails, end screen and channel text, with its own `render.mjs` |

Every SVG is plain paths with the text outlined, so none of them needs a font installed.

## Colour

Token names match the `@theme` block in `src/ScribeWorks.Client/src/index.css` (`--color-<name>`, used as `bg-ground`, `text-ink-muted` and so on). The palette keeps today's names and adds `signal-text`, `signal-soft`, `danger`, `danger-soft`, `ok` and `ok-soft`.

| Token | Light | Dark | What it is for |
|---|---|---|---|
| `ground` | `#faf7f2` | `#151210` | Page background (warm paper / warm black) |
| `panel` | `#ffffff` | `#1e1a17` | Cards, inputs, sheets |
| `edge`, `edge-strong` | `#e8e1d6`, `#d6ccbe` | `#2f2925`, `#3d3530` | Borders; strong for inputs and hovered borders |
| `ink` | `#1d1a17` | `#f3eee7` | Headings and primary text |
| `ink-dim` | `#2f2a26` | `#e2dbd2` | Body text |
| `ink-muted`, `ink-faint` | `#6b635a`, `#756d64` | `#a89f95`, `#968d83` | Secondary text; placeholders and meta |
| `signal` | `#c8401e` | `#f0643f` | The brand vermilion: primary buttons, the record button, focus rings, the mark |
| `signal-ink` | `#ffffff` | `#1a0d08` | Text and icons on `signal` |
| `signal-text` | `#b23517` | `#f47a58` | Links and signal-coloured text (a shade that passes 4.5:1, which `signal` itself does not) |
| `signal-soft` | `#fbe7df` | `#3a211a` | Selected rows, chips, highlights |
| `danger`, `danger-soft` | `#a3123a`, `#fbe4ea` | `#ff7a98`, `#3d1a24` | Errors and destructive actions |
| `ok`, `ok-soft` | `#18794e`, `#e3f4ea` | `#4cc38a`, `#15302a` | Success |

Contrast (WCAG 2; `build.py` prints this table):

| Pair | Needs | Light | Dark |
|---|---|---|---|
| `ink` on `ground` | 4.5 | 16.2 ✓ | 16.2 ✓ |
| `ink-dim` on `ground` | 4.5 | 13.3 ✓ | 13.6 ✓ |
| `ink-muted` on `ground` | 4.5 | 5.5 ✓ | 7.2 ✓ |
| `ink-muted` on `panel` | 4.5 | 5.9 ✓ | 6.6 ✓ |
| `ink-faint` on `panel` | 4.5 | 5.1 ✓ | 5.3 ✓ |
| `signal-text` on `ground` | 4.5 | 5.8 ✓ | 6.9 ✓ |
| `signal-text` on `panel` | 4.5 | 6.2 ✓ | 6.4 ✓ |
| `signal-ink` on `signal` | 4.5 | 5.0 ✓ | 6.0 ✓ |
| `signal` on `ground` | 3.0 | 4.7 ✓ | 5.9 ✓ |
| `danger` on `ground` | 4.5 | 7.3 ✓ | 7.5 ✓ |
| `danger` on `panel` | 4.5 | 7.8 ✓ | 7.0 ✓ |
| `ok` on `panel` | 4.5 | 5.4 ✓ | 7.8 ✓ |

### Rules

- Use one signal per screen. Vermilion is for the primary action (New recording, Record/Stop) and the brand mark. Secondary buttons are ghost buttons (`edge-strong` border, `ink-muted` text).
- Keep signal and danger apart. Vermilion sits close to error red, so destructive actions never use a filled `signal` button. Use `danger` text or an outlined `danger` button, always with a word ("Delete note") and never with colour alone. Errors use `danger`, with an icon.
- Recording uses signal. The recording dot, the live waveform and the stop button are `signal`, and the "Recording" label says it in words too.
- Text in the signal colour uses `signal-text`, never `signal`, because `signal` fails 4.5:1 for body-size text on light.
- Check every new screen in both light and dark. The web app follows `prefers-color-scheme`; there is no in-app toggle yet.

## Logo

- Clear space: a quarter of the square's width on every side. Nothing else goes inside it.
- Minimum size: the mark is 16 px (favicon) and the lockup is 20 px tall. Below 24 px the waveform reads as a texture, which is fine.
- Which file: `mark.svg` / `lockup-light.svg` on `ground`, `panel` and other light grounds; `mark-dark.svg` / `lockup-dark.svg` on dark grounds. The app icon is the same in both themes: full-bleed light `signal` with a white S.
- Don't set the S in another font, recolour the square outside the palette, put the S on its own without the square (except the app icon, where the tile is the square), stretch it, or add effects such as shadows, gradients or outlines.
- The wordmark is always one word, `ScribeWorks`, with a capital W. The two-tone version (`Works` at 62%) is only for the lockup; in running text the name is plain.

## Type

The UI keeps the system sans stack (`--font-sans`). Inter appears only in the wordmark and Fraunces only in the S, both outlined, so no web font ships. The YouTube headlines in [`youtube/`](youtube/) are Inter too, and they are only ever images.

## Not done yet

This folder is the reference. Applying it to each surface is a separate task:

- Web app: swap the `@theme` colours in `src/ScribeWorks.Client/src/index.css` for `tokens.css` (light default plus the dark media block), replace `public/favicon.svg` with `logo/favicon.svg`, and add the apple-touch icon. Today's UI is dark-only with the template amber, and its Playwright screenshot baselines will change.
- Phone app: `app.json` has no `icon`, `adaptiveIcon` or splash config yet; point them at `png/`. That is a native change, so the `mobile-android-build` CI job runs.
- Docs site (`scribeworksapp/docs`, Starlight): logo, favicon and accent colours.

## Rebuilding

Change colours in `tokens.json` (and only there), then regenerate:

```bash
uv venv /tmp/brand-venv && VIRTUAL_ENV=/tmp/brand-venv uv pip install -r design/brand/build/requirements.txt
/tmp/brand-venv/bin/python -I design/brand/build/build.py --fonts /tmp/brand-fonts
```

The script downloads Fraunces and Inter (both SIL Open Font License 1.1, from github.com/google/fonts) into `--fonts` once, outlines the S and the wordmark, writes `logo/`, `png/`, `tokens.css` and `overview.png`, and prints the contrast table to paste above. The mark's geometry (S size and baseline, the waveform's points) is at the top of `build.py`.
