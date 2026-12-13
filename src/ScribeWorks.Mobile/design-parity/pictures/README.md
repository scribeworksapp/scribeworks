# Phone pictures

Whole phone screens for the docs, drawn from the app with made-up sample data, in light and dark. The docs repo's
AGENTS.md ("Pictures") says how the PNGs get onto the site.

## Draw

```
cd src/ScribeWorks.Mobile
pnpm run pictures                 # every scene
pnpm run pictures -- -g setup-card   # scenes whose name matches
```

It runs in the Playwright image the CI uses (`mcr.microsoft.com/playwright:v1.62.0-resolute`, already on the machine, never
pulled). Output: `src/pictures-out/phone/<page>-<what>-<light|dark>.png`, 824 x 1784 (412 x 892 at 2x). Open every PNG
and look at it before you commit the scene.

## Add a scene

1. Pick the area file for your task: `setup`, `phone`, `languages`, `lock`, `speakers`, `voice` or `landing`. They are
   all joined in `index.ts` already; don't edit it.
2. Add `'pic-<page>-<what>': Scenario` to its `scenarios` object. The PNG is `<page>-<what>-<theme>.png`.
3. Seed from `sample.ts` (`seedSession`, `seedRecordings`, `seedWeeklyPlanning`, `now`). `setup.ts` is a worked example:
   a wizard step, a sheet (`sheet`) and a screen with a tab bar (`tabBar`).
4. Draw it.

Area files are read in plain Node, so they import no app module at the top level. Load the screen and the seeds inside
`seed` with `await import(...)`, as `setup.ts` does.

A scene shows the whole 412 x 892 screen. Where the app has a nav bar or tab bar, set `nav` or `tabBar` on the scene.

## Sample data

Alex Morgan (the signed-in owner and admin, alex@example.com), Priya Nair, Sam Lee, Lena Fischer, on
`https://scribe.example.com`. Recordings: "Weekly planning" (3 December 2026, 10:00, 31:55, from "Voice recorder"),
"Candidate interview, backend", "Lecture 6: Consensus and Raft", "Voice note: contractor list", "Supplier call, Bangkok".
The screens that print the time get `now` (5 December 2026, 10:48).

## Not allowed

- Faked UI: no drawn-in elements, no CSS overrides, no masks. A picture is the app as it is on `main`.
- The recorder maker's brand, real names, real addresses, company hosts or phone models. `seeds.ts` and the contract
  goldens still carry some (the golden speaker files say "Joel" and the brand), so don't import their data. Copy what you
  need into your scene file.
- Changing a baseline (`*-snapshots/`), a spec, a fixture or a seed. Scenes here never get a baseline.
- Lock-screen cards, the Quick Settings tile, widgets and the watch: those are device photos, not scenes.
