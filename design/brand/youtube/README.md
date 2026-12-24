# ScribeWorks on YouTube

Art for the ScribeWorks YouTube channel. Upload the files in `export/`, and paste the name, description, links and keywords from [`channel-text.md`](channel-text.md).

![The channel banner: “You talk. It writes.” beside a pulse line](export/banner-c-pulse.png)

| Demo | How-to | What’s new |
|---|---|---|
| ![See who said what: speakers in ScribeWorks](export/thumb-demo-who-said-what.png) | ![Run your own ScribeWorks server](export/thumb-howto-self-host.png) | ![What’s new in ScribeWorks, December 2026](export/thumb-whats-new.png) |

Open `preview.html` in a browser to see the channel as it looks on a laptop, a phone and a TV, in light and dark mode.

## Files

| File | Where it goes | YouTube’s rule |
|---|---|---|
| `export/profile.png`, 800x800 | Profile picture | Shown as a circle, under 15 MB |
| `export/banner-*.png`, 2560x1440 | Banner, three to rotate | Under 6 MB, with text inside the middle 1544x423 |
| `export/watermark.png`, 300x300 | Video watermark | At least 150x150, under 1 MB |
| `export/thumb-*.png`, 3840x2160 | Video thumbnails | 16:9, under 50 MB from a computer |
| `export/short-ask-your-agent.png`, 2160x3840 | Short cover | 9:16 |
| `export/end-screen.png`, 1920x1080 | The last 5 to 20 seconds of a video | YouTube’s buttons cover the outlined slots |

There are three banners, so the channel can change them now and then. Start with `banner-c-pulse.png`. The rules come from YouTube’s help pages on [channel branding](https://support.google.com/youtube/answer/10456525) and [thumbnails](https://support.google.com/youtube/answer/72431), read on 2026-12-13.

## Making a thumbnail

The thumbnails in `export/` are examples. Add an entry to `thumbnails.json` with one of the four types (`demo`, `howto`, `new`, `short`), then draw it:

```bash
(cd src && pnpm install --frozen-lockfile)        # once
node design/brand/youtube/render.mjs thumb        # draws every image with "thumb" in its name; leave it out to draw them all
```

`art.mjs` holds the drawings and `lib.mjs` the fonts. `render.mjs` fails if a file is over YouTube’s limit.

- Keep a headline to five words or fewer, on two or three lines.
- Leave the bottom right corner empty, because YouTube puts the video’s length there.
- Only name features that are on `main`.

## Choices

Settled on 2026-12-13 in a Lavish review.

- **Banner:** the pulse from the logo on vermilion, with “You talk. It writes.”
- **Colour by type:** demos are on paper, how-tos are vermilion and release videos are dark, so each kind is easy to spot in a list.
- **Type:** headlines are Inter ExtraBold, to match the wordmark. The five weights in `fonts/` are used only for drawing these images, under the SIL Open Font License (`fonts/OFL.txt`).

The names, times and quotes in the images are sample data.
