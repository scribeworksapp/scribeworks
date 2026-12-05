# SCR-6 mockups: choosing the LLM

SCR-6 grows SCR-3's single endpoint into a choice of providers (OpenRouter, a local server, a custom endpoint). It adds a default model with per-task overrides, people's own keys, and tokens and cost per recording.

Open [`scr-6-llm-mockups.html`](scr-6-llm-mockups.html) in a browser for every screen with its notes and a light/dark toggle. The PNGs in `png/` are the same screens at 2×, in light and dark. They follow the brand kit in [`../brand`](../brand/README.md) and extend the settled v1 screens in [`../scr-2-v1`](../scr-2-v1/README.md).

![Settings › AI (admin)](png/w6-settings-ai-admin-light.png)

## Screens

| Screen | Name | PNG (light / dark) |
|---|---|---|
| W6 | Settings › AI (admin) | `w6-settings-ai-admin-*` |
| W7 | Add a local server, with model discovery | `w7-add-a-local-server-with-model-discovery-*` |
| W8 | Add OpenRouter | `w8-add-openrouter-*` |
| W9 | Add a custom endpoint | `w9-add-a-custom-endpoint-*` |
| W10 | The model picker | `w10-the-model-picker-*` |
| W11 | A person with their own key | `w11-a-person-with-their-own-key-*` |
| W12 | Own keys locked by the admin | `w12-own-keys-locked-by-the-admin-*` |
| W13 | A recording: which model made what | `w13-a-recording-which-model-made-what-*` |
| W14 | Usage (admin) | `w14-usage-admin-*` |
| P10 | Settings, with AI on your server | `p10-settings-with-ai-on-your-server-*` |
| P11 | Details on a recording | `p11-details-on-a-recording-*` |
|  | How it fits together (diagram) | `overview-*` |
|  | States | `states-*` |

## Decisions

Joel settled these on 2026-12-05 in the Lavish review, and they are recorded on the Feature in ShipLean.

### SCR-6 D1 to D9

| # | Question | Answer |
|---|---|---|
| D1 | Which providers are first-class? | OpenRouter, Local server with discovery, and Custom |
| D2 | Can people use their own keys by default? | Off by default; the admin turns it on |
| D3 | Who sees cost? | Everyone sees tokens and cost on their own recordings; admins see the whole server; local says "free" |
| D4 | One model per task, or a default with overrides? | A default model, with an optional model per task |
| D5 | Budgets and spend caps? | None in ScribeWorks: show credit and the key's limit, set the limit on OpenRouter |
| D6 | A fallback model if the main one fails? | An optional fallback for each task; a local task never falls back to the cloud |
| D7 | Does the phone app show any of this? | Read-only: the server's models, Local or Cloud, and per-recording details |
| D8 | Can someone regenerate one recording with a different model? | Yes: the task's model, other models in use on the server, or the picker |
| D9 | "Only use hosts that don't keep the text" on OpenRouter | On by default; the admin can turn it off; it applies to own keys too |

## Regenerating the PNGs

[`../shoot-mockups.mjs`](../shoot-mockups.mjs) renders every frame, the diagram and the states in both themes. It needs `playwright-core` and a Chromium binary:

```bash
npm i --prefix /tmp/pw playwright-core@1.62.0 && cp design/shoot-mockups.mjs /tmp/pw/
CHROME=<path to chrome-headless-shell or chromium> node /tmp/pw/shoot-mockups.mjs $PWD/design/scr-6-llm/scr-6-llm-mockups.html
```
