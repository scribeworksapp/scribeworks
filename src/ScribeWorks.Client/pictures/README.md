# Web pictures

These scenes draw whole pages of the web app, with the top bar, from made-up sample data. The docs site shows the PNGs.
They are not tests and make no baselines.

## Draw

From `src/ScribeWorks.Client`, after `pnpm install --frozen-lockfile` in `src`:

```bash
pnpm run pictures              # every scene
pnpm run pictures -- -g web-recording   # scenes whose name matches
```

It runs `pictures/draw.sh`, which uses `mcr.microsoft.com/playwright:v1.62.0-resolute` (already on the machine, never
pulled), as your user, with 4 workers. Each scene writes `src/pictures-out/web/<name>-light.png` and `<name>-dark.png`,
1280 wide at 2x. The folder is git ignored. Fonts differ on other machines, so don't draw outside the image.

## Add a scene

Make `pictures/<area>.pic.tsx` (one file per task) and call `scene` from `./scene`:

```tsx
scene({
    name: 'web-recording', // <page>-<what it shows>, lower case, dashes
    route: `/recordings/${WEEKLY_PLANNING_ID}`,
    api: recordingApi(WEEKLY_PLANNING), // path (no query) to sample, or (url) => sample
    ready: 'Text that is on screen once the page has loaded',
    act: async (page) => {}, // optional: a click or a hover
    height: 800, // optional: picture height in CSS px (default 800), always 1280 wide at 2x
    fullPage: false, // optional: opt in to the whole page, however tall
});
```

- The picture is the viewport (1280 x `height`), so the top bar is always in it. Use `act` to scroll to the part the page is about,
  and keep pictures short enough for a docs page. `fullPage` is for the rare page that needs it.
- `me` defaults to Alex Morgan, the admin. Use `ME_SIGNED_OUT` for the sign-in page.
- The scene already serves `/api/me`, `/api/auth/options`, `/api/storage`, `/api/settings/ai/alerts` and
  `/api/webhooks/notices`, and a silent WAV for any `/audio` URL, as long as the recording's page in `api` has `durationMs` (the player then shows the real length). Put anything else the page asks for in `api`.
- A call with no sample fails the scene and names the call, so a picture never shows a silent error. Add the sample
  to `pictures/sample/` (typed with the types in `src/api/`), not to the scene, if a second scene could use it.
- Open every PNG before you commit. Look for a brand name, real names, cut-off text, missing icons, error states and
  empty boxes.

## Sample data

`pictures/sample/` holds the cast and the recordings: Alex Morgan (the signed-in admin, You), Priya Nair, Sam Lee and
Lena Fischer at `example.com`, the server `https://scribe.example.com`, and the recordings "Weekly planning" (Thursday 3 December
2026, 10:00, 31:55, from "Voice recorder"), "Candidate interview, backend", "Lecture 6: Consensus and Raft", "Voice note:
contractor list" and "Supplier call, Bangkok" (Thai and English). `WEEKLY_PLANNING` has a ready summary, named speakers,
clean text and two webhooks. `BANGKOK` has languages and no summary.

## Not allowed

- Changing a test baseline, spec, fixture or seed. Don't import `src/design-parity/fixtures`: they carry real names.
- Faking the app: no drawn-in elements, no CSS overrides, no masks. A scene shows the page as it is on `main`.
- Cutting the top bar off a picture.
- The recorder maker's brand in any text, name or picture. The source is "Voice recorder".

## The host

The harness serves the app as `scribe.example.com` (Chrome is told to map that name to the harness's server, and `scene.tsx`
makes `mount` open it), so pages that print the host show the sample server.
