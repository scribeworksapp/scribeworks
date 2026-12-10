# SCR-7 mockups: MCP access for agents

SCR-7 adds an MCP server at /mcp, behind OAuth on v1's Google sign-in. People connect Claude, Cursor or ChatGPT from Settings › Agents, approve a consent screen with Read and Rename scopes, and can see and revoke their connected agents.

Open [`scr-7-mcp-mockups.html`](scr-7-mcp-mockups.html) in a browser for every screen with its notes and a light/dark toggle. The PNGs in `png/` are the same screens at 2×, in light and dark. They follow the brand kit in [`../brand`](../brand/README.md) and extend the settled v1 screens in [`../scr-2-v1`](../scr-2-v1/README.md).

![Settings › Agents: connect an agent](png/w6-settings-agents-connect-an-agent-light.png)

## Screens

| Screen | Name | PNG (light / dark) |
|---|---|---|
| W6 | Settings › Agents: connect an agent | `w6-settings-agents-connect-an-agent-*` |
| W7 | Connected agents | `w7-connected-agents-*` |
| W8 | Consent | `w8-consent-*` |
| S9 | Not signed in yet | `s9-not-signed-in-yet-*` |
| W9 | Agent activity | `w9-agent-activity-*` |
| A1 | An agent using it (illustrative) | `a1-an-agent-using-it-illustrative-*` |
| W10 | A recording opened from an agent's link | `w10-a-recording-opened-from-an-agent-s-link-*` |
| P10 | Settings with an Agents row | `p10-settings-with-an-agents-row-*` |
| P11 | Consent on a phone | `p11-consent-on-a-phone-*` |
|  | States | `states-*` |
|  | Tools reference | `tools-*` |
|  | An agent using it | `inuse-*` |

## Decisions

These were settled on 2026-12-05 in the Lavish review, and they are recorded on the Feature in ShipLean.

### SCR-7 D1 to D10

| # | Question | Answer |
|---|---|---|
| D1 | What does MCP sign-in build on, and does it wait for SCR-8? | Build on v1's Google sign-in with OAuth only, so there are no tokens to paste |
| D2 | Are write tools in the first cut? | Yes, rename only: rename_recording now, rename_speaker when SCR-5 lands |
| D3 | How finely can you limit what an agent does? | Two scopes, Read and Rename, and you can untick Rename on the consent screen |
| D4 | Can an admin's agent see everyone's recordings? | No: an agent sees only its own person's recordings, admins included |
| D5 | Do tool results link back to the recording at a timestamp? | Yes: every recording and every line has a url with ?t=, and W2 seeks there and highlights the line without playing |
| D6 | Can an admin turn agent access off for the whole server? | Yes: on by default, with an admin switch in Settings. Off refuses every call and keeps connections |
| D7 | Do we build an activity log of agent calls? | Yes: your own log in Settings › Agents, kept 30 days, nothing on the recording page |
| D8 | What about tools whose data doesn't exist yet? | Each tool ships with its feature, and version=clean falls back to raw |
| D9 | How do long transcripts and search reach an agent? | Search covers titles and transcript text and returns hits with timestamps. get_transcript takes a time range and pages about 15 minutes at a time |
| D10 | Which agents can register with your server? | Any client can register, as in ShipLean. Consent shows its name and site, and only approved people can press Allow |

## Regenerating the PNGs

[`../shoot-mockups.mjs`](../shoot-mockups.mjs) renders every frame, the diagram and the states in both themes. It needs `playwright-core` and a Chromium binary:

```bash
npm i --prefix /tmp/pw playwright-core@1.62.0 && cp design/shoot-mockups.mjs /tmp/pw/
CHROME=<path to chrome-headless-shell or chromium> node /tmp/pw/shoot-mockups.mjs $PWD/design/scr-7-mcp/scr-7-mcp-mockups.html
```
