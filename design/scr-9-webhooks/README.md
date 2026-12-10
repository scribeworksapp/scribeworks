# SCR-9 mockups: webhooks and the event bus

Events about recordings go onto an in-memory event queue inside the server, or onto Redis when the server runs as a cluster. Webhooks are the first outlet for those events. The mockups cover personal and server webhooks, signed deliveries, retries, a delivery log and redelivery.

Open [`scr-9-webhooks-mockups.html`](scr-9-webhooks-mockups.html) in a browser for every screen with its notes and a light/dark toggle. The PNGs in `png/` are the same screens at 2×, in light and dark. They follow the brand kit in [`../brand`](../brand/README.md) and extend the settled v1 screens in [`../scr-2-v1`](../scr-2-v1/README.md).

![Your webhooks](png/w6-your-webhooks-light.png)

## Screens

| Screen | Name | PNG (light / dark) |
|---|---|---|
| W6 | Your webhooks | `w6-your-webhooks-*` |
| W7 | Server webhooks (admin) | `w7-server-webhooks-admin-*` |
| W8 | Edit a webhook | `w8-edit-a-webhook-*` |
| W9 | The secret, shown once | `w9-the-secret-shown-once-*` |
| W9 | Rotate the secret | `w9-rotate-the-secret-*` |
| W10 | Delivery log | `w10-delivery-log-*` |
| W11 | One delivery | `w11-one-delivery-*` |
| W12 | How to check a signature | `w12-how-to-check-a-signature-*` |
| W13 | A recording, with its webhooks | `w13-a-recording-with-its-webhooks-*` |
| P10 | Settings, with Webhooks | `p10-settings-with-webhooks-*` |
| P11 | Keep one recording out of webhooks | `p11-keep-one-recording-out-of-webhooks-*` |
|  | How it fits together (diagram) | `overview-*` |
|  | States | `states-*` |
|  | Events and payloads | `events-*` |

## Decisions

These were settled on 2026-12-05 in the Lavish review, and they are recorded on the Feature in ShipLean.

### SCR-9 D1 to D11

| # | Question | Answer |
|---|---|---|
| D1 | What does a payload carry: the text, or IDs and a link? | IDs and a 24-hour fetch link by default, with an "Include the text" switch per webhook |
| D2 | Who can add server webhooks, and who sees them? | Admins only, and everyone sees their names and hosts in their own Settings › Webhooks |
| D3 | Can a person keep one recording out of webhooks? | Yes: a "Send to webhooks" switch per recording, on by default, which stops personal and server webhooks |
| D4 | Retry schedule, and when to turn a webhook off | Retry after 1 minute, 1 hour and 6 hours (4 tries, as ShipLean does); turn off after 10 failed deliveries in a row |
| D5 | How is the owner told a webhook was turned off? | A banner in the web app always, plus email when the server has SMTP set up |
| D6 | How are deliveries signed? | Standard Webhooks: webhook-id, webhook-timestamp, webhook-signature |
| D7 | Event names, and is transcript.ready its own event? | dot.case, like summary.ready, and keep all six events, transcript.ready included |
| D8 | How long is the delivery log kept? | 30 days, with request and response bodies, then deleted |
| D9 | Which URLs can a webhook point at? | Personal: https and public addresses only. Server webhooks (admin): any address, http allowed |
| D10 | How is the event bus built? | The maintainer's own answer: no outbox in the database. An in-memory event queue inside the server, with an option to move it to Redis (`SCRIBEWORKS_REDIS_URL`) when the server runs as a cluster |
| D11 | Slack-formatted messages: in this feature or later? | Later, as its own feature. SCR-9 sends JSON only, and the docs show a Zapier and n8n recipe for Slack |

## Regenerating the PNGs

[`../shoot-mockups.mjs`](../shoot-mockups.mjs) renders every frame, the diagram and the states in both themes. It needs `playwright-core` and a Chromium binary:

```bash
npm i --prefix /tmp/pw playwright-core@1.62.0 && cp design/shoot-mockups.mjs /tmp/pw/
CHROME=<path to chrome-headless-shell or chromium> node /tmp/pw/shoot-mockups.mjs $PWD/design/scr-9-webhooks/scr-9-webhooks-mockups.html
```
