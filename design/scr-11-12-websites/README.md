# SCR-11 and SCR-12 mockups: the docs site and the landing page

These mockups cover two sites. scribeworks.app is one plain HTML page that says what ScribeWorks is, and docs.scribeworks.app is a Starlight site like slide-works/docs. Both are drawn at desktop and phone widths, in light and dark.

Open [`scr-11-12-websites-mockups.html`](scr-11-12-websites-mockups.html) in a browser to see every screen with its notes and a light/dark toggle. The PNGs in `png/` are the same screens at 2×, in light and dark. The screens follow the brand kit in [`../brand`](../brand/README.md) and extend the settled v1 screens in [`../scr-2-v1`](../scr-2-v1/README.md).

![Landing, desktop](png/w6-landing-desktop-light.png)

## Screens

| Screen | Name | PNG (light / dark) |
|---|---|---|
| W6 | Landing, desktop | `w6-landing-desktop-*` |
| W7 | Landing, phone width | `w7-landing-phone-width-*` |
| S9 | Before the store listings | (in the HTML only) |
| W8 | Install with Docker, desktop | `w8-install-with-docker-desktop-*` |
| W9 | Phone width, menu closed | `w9-phone-width-menu-closed-*` |
| W10 | Phone width, menu open | `w10-phone-width-menu-open-*` |
| S10 | Callout styles | (in the HTML only) |
| W11 | Search | `w11-search-*` |
| W12 | A page for a planned feature | `w12-a-page-for-a-planned-feature-*` |

## Decisions

These were settled on 2026-12-05 in the Lavish review, and they are recorded on the Feature in ShipLean.

### SCR-11 D1 to D5

| # | Question | Answer |
|---|---|---|
| D1 | Which docs generator? | Same as SlideWorks docs: Starlight |
| D2 | One repo for the landing and the docs, or two? | Two: scribeworksapp/scribeworks.app and scribeworksapp/docs |
| D3 | Where does "Install with Docker" start? | From the published image: a compose.yml in the docs that pulls ghcr.io/scribeworksapp/scribeworks |
| D4 | Features that aren't built yet | Landing: a "Coming" list. Docs: pages in the nav with a Planned badge, each saying what's planned and linking its issue |
| D5 | Analytics on the landing and docs | None |

### SCR-12 D1 to D7

| # | Question | Answer |
|---|---|---|
| D1 | One repo for the landing and the docs, or two? | Two: scribeworksapp/scribeworks.app and scribeworksapp/docs |
| D2 | The hero line | Record anything. Transcribed on your phone, kept on your server. |
| D3 | A live demo, or pictures only? | Pictures only: drawn screens now, real screenshots once v1 ships |
| D4 | Store badges before the apps are published | Show the badges marked "Coming soon", not linked, with a link to build the app from source |
| D5 | Features that aren't built yet | Landing: a "Coming" list. Docs: pages in the nav with a Planned badge, each saying what's planned and linking its issue |
| D6 | Where does the privacy policy live? | scribeworks.app/privacy, a second page on the landing site |
| D7 | Analytics on the landing and docs | None |

## Regenerating the PNGs

[`../shoot-mockups.mjs`](../shoot-mockups.mjs) renders every frame, the diagram and the states in both themes. It needs `playwright-core` and a Chromium binary:

```bash
npm i --prefix /tmp/pw playwright-core@1.62.0 && cp design/shoot-mockups.mjs /tmp/pw/
CHROME=<path to chrome-headless-shell or chromium> node /tmp/pw/shoot-mockups.mjs $PWD/design/scr-11-12-websites/scr-11-12-websites-mockups.html
```
