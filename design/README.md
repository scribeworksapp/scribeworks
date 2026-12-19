# Design

ScribeWorks uses the Rubric palette: warm paper and ink with one vermilion signal colour, and warm black in dark. Text is Noto Sans, set small: 13 px for most web text, 15 px for body text on the phone. Screens are dense and nearly flat, with thin borders around panels and small corners. Light and dark both follow the system, with no switch in the app.

Read this before any UI work. For a logo or an icon, go to [`brand/`](brand/README.md).

## Colours

The names are the tokens in [`brand/tokens.css`](brand/tokens.css), without the `--color-` prefix. The web app uses them as Tailwind classes (`bg-ground`, `text-ink-muted`) and the phone app in camel case (`inkMuted`).

| Token | Light | Dark | What it is for |
|---|---|---|---|
| `ground` | `#faf7f2` | `#151210` | Page background |
| `panel` | `#ffffff` | `#1e1a17` | Cards, inputs, sheets |
| `edge`, `edge-strong` | `#e8e1d6`, `#d6ccbe` | `#2f2925`, `#3d3530` | Borders; strong for inputs and hovered borders |
| `ink` | `#1d1a17` | `#f3eee7` | Headings and primary text |
| `ink-dim` | `#2f2a26` | `#e2dbd2` | Body text |
| `ink-muted`, `ink-faint` | `#6b635a`, `#756d64` | `#a89f95`, `#968d83` | Secondary text; placeholders and meta |
| `signal` | `#c8401e` | `#f0643f` | The brand vermilion: primary buttons, the record button, focus rings, the mark |
| `signal-ink` | `#ffffff` | `#1a0d08` | Text and icons on `signal` |
| `signal-text` | `#b23517` | `#f47a58` | Links and other text in the signal colour |
| `signal-soft` | `#fbe7df` | `#3a211a` | Selected rows, chips, highlights |
| `danger`, `danger-soft` | `#a3123a`, `#fbe4ea` | `#ff7a98`, `#3d1a24` | Errors and destructive actions |
| `ok`, `ok-soft` | `#18794e`, `#e3f4ea` | `#4cc38a`, `#15302a` | Success |
| `info`, `info-soft` | `#2f5d8a`, `#e4edf6` | `#8bb8e8`, `#1b2733` | Information and work in progress |
| `wait`, `wait-soft` | `#8a6100`, `#f8efd6` | `#e0b24f`, `#2f2715` | Waiting, or needs attention |

### Rules

- Use one signal per screen. Vermilion is for the primary action (New recording, Record/Stop) and the brand mark. Secondary buttons are ghost buttons (`edge-strong` border, `ink-muted` text).
- Keep signal and danger apart. Vermilion sits close to error red, so destructive actions never use a filled `signal` button. Use `danger` text or an outlined `danger` button, always with a word ("Delete note") and never with colour alone. Errors use `danger`, with an icon.
- Recording uses signal. The recording dot, the live waveform and the stop button are `signal`, and the "Recording" label says it in words too.
- Text in the signal colour uses `signal-text`. `signal` is too light for text on `signal-soft` (4.2:1 in light) and only just passes on `ground`.
- Text on a soft background uses the colour of the same name: `ok` on `ok-soft`, `wait` on `wait-soft`. On `signal-soft` use `ink` or `signal-text`.
- Check every new screen in both light and dark. A page that links `brand/tokens.css` can force one with `data-theme="light"` or `data-theme="dark"` on `<html>`. The web app follows the system only.

### Contrast

WCAG 2 ratios. Text needs 4.5:1; `signal` as a fill or a focus ring needs 3:1. `primary`, `destructive`, `success`, `warning` and `ring` in the manifest (`signal`, `danger`, `ok`, `wait`, `signal`) all reach 4.5:1 on `ground` and `panel`, so none of them is too light for text there.

| Pair | Needs | Light | Dark |
|---|---|---|---|
| `ink` on `ground` | 4.5 | 16.2 ✓ | 16.2 ✓ |
| `ink` on `panel` | 4.5 | 17.3 ✓ | 15.0 ✓ |
| `ink-dim` on `ground` | 4.5 | 13.3 ✓ | 13.6 ✓ |
| `ink-muted` on `ground` | 4.5 | 5.5 ✓ | 7.2 ✓ |
| `ink-muted` on `panel` | 4.5 | 5.9 ✓ | 6.6 ✓ |
| `ink-faint` on `ground` | 4.5 | 4.8 ✓ | 5.7 ✓ |
| `ink-faint` on `panel` | 4.5 | 5.1 ✓ | 5.3 ✓ |
| `signal-text` on `ground` | 4.5 | 5.8 ✓ | 6.9 ✓ |
| `signal-text` on `panel` | 4.5 | 6.2 ✓ | 6.4 ✓ |
| `signal-text` on `signal-soft` | 4.5 | 5.2 ✓ | 5.5 ✓ |
| `signal-ink` on `signal` | 4.5 | 5.0 ✓ | 6.0 ✓ |
| `ink` on `signal-soft` | 4.5 | 14.5 ✓ | 12.9 ✓ |
| `signal` on `ground` | 3.0 | 4.7 ✓ | 5.9 ✓ |
| `signal` on `panel` | 3.0 | 5.0 ✓ | 5.4 ✓ |
| `danger` on `ground` | 4.5 | 7.3 ✓ | 7.5 ✓ |
| `danger` on `panel` | 4.5 | 7.8 ✓ | 7.0 ✓ |
| `danger` on `danger-soft` | 4.5 | 6.4 ✓ | 6.2 ✓ |
| `ok` on `ground` | 4.5 | 5.1 ✓ | 8.4 ✓ |
| `ok` on `panel` | 4.5 | 5.4 ✓ | 7.8 ✓ |
| `ok` on `ok-soft` | 4.5 | 4.7 ✓ | 6.4 ✓ |
| `wait` on `ground` | 4.5 | 5.2 ✓ | 9.5 ✓ |
| `wait` on `panel` | 4.5 | 5.5 ✓ | 8.8 ✓ |
| `wait` on `wait-soft` | 4.5 | 4.8 ✓ | 7.5 ✓ |
| `info` on `ground` | 4.5 | 6.4 ✓ | 9.0 ✓ |
| `info` on `panel` | 4.5 | 6.9 ✓ | 8.3 ✓ |
| `info` on `info-soft` | 4.5 | 5.8 ✓ | 7.3 ✓ |

`brand/build/build.py` prints this table. After a colour change, paste the new one here.

## Type, spacing and corners

`brand/tokens.css` has these in px. The web app gets the same sizes from Tailwind, in rem.

| Token | Values | On the web |
|---|---|---|
| `--text-xs`, `--text-meta`, `--text-sm`, `--text-base` | 12, 13, 14, 16 px | `text-xs` to `text-base`. `text-meta` is the usual one |
| `--text-lg`, `--text-xl`, `--text-2xl`, `--text-3xl` | 18, 20, 24, 30 px | `text-lg` to `text-3xl`, for headings |
| `--space-xs`, `-s`, `-m`, `-l`, `-xl`, `-xxl` | 4, 8, 12, 16, 24, 32 px | Steps 1, 2, 3, 4, 6 and 8 (`p-3` is `--space-m`) |
| `--radius-panel` | 8 px | `rounded-panel` |

The phone app uses the same spacing steps (`space.xs` to `space.xxl`) but has its own type sizes and corners, in `src/ScribeWorks.Mobile/src/theme/tokens.ts`. There are no shadow tokens.

## Files

| File | What it holds |
|---|---|
| [`design-system.json`](design-system.json) | The manifest for tools: where everything below is, and which token fills each standard role |
| [`brand/tokens.json`](brand/tokens.json) | The source of every colour, in light and dark, and of the shared fonts and sizes. Change colours here |
| [`brand/tokens.css`](brand/tokens.css) | The same tokens as plain CSS, generated by `brand/build/build.py` |
| [`brand/`](brand/README.md) | Logos, app icons, favicon and social cards, with the rules for using them |
| [`src/ScribeWorks.Client/src/index.css`](../src/ScribeWorks.Client/src/index.css) | The web app's fonts, meta text size, panel radius and shared classes (`panel`, `field`, `btn-signal`, `btn-ghost`) |
| [`src/ScribeWorks.Client/src/styles/tokens.css`](../src/ScribeWorks.Client/src/styles/tokens.css) | The web app's copy of the colours as a Tailwind `@theme` block, plus the speaker colours |
| [`src/ScribeWorks.Mobile/src/theme/`](../src/ScribeWorks.Mobile/src/theme/) | The phone app's colours, type, spacing, radius and sizes (`tokens.ts`), and its controls |
| [`docs/phone-design-checks.md`](../docs/phone-design-checks.md) | The phone's rules for touch, motion, font size and density, and how to check them on a device |
| [`DesignParity.spec.tsx-snapshots/`](../src/ScribeWorks.Client/src/design-parity/DesignParity.spec.tsx-snapshots/), [`screens.spec.ts-snapshots/`](../src/ScribeWorks.Mobile/design-parity/screens.spec.ts-snapshots/) | What the web and phone screens look like now, in light and dark |
