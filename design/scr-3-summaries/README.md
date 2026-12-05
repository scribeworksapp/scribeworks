# SCR-3 mockups: summaries of each recording

A summary on each recording: overview, key points, decisions and action items, made by the server's one OpenAI-compatible endpoint (SCR-3 D1). The summary sits above the transcript on the W2 page, and can be edited, regenerated with another template, and rolled back. Prompt templates are managed in Settings, and each person chooses a fixed template or Detect: stage 1 reads the start of the transcript to pick the type, then stage 2 summarises in a fresh context window.

Open [`scr-3-summaries-mockups.html`](scr-3-summaries-mockups.html) in a browser for every screen with its notes and a light/dark toggle. The PNGs in `png/` are the same screens at 2×, in light and dark. They follow the brand kit in [`../brand`](../brand/README.md) and extend the settled v1 screens in [`../scr-2-v1`](../scr-2-v1/README.md).

![A recording with its summary](png/w6-a-recording-with-its-summary-light.png)

## Screens

| Screen | Name | PNG (light / dark) |
|---|---|---|
| W6 | A recording with its summary | `w6-a-recording-with-its-summary-*` |
| W7 | Editing a summary by hand | `w7-editing-a-summary-by-hand-*` |
| W8 | Picking a template | `w8-picking-a-template-*` |
| W9 | Regenerating over hand edits | `w9-regenerating-over-hand-edits-*` |
| W10 | Summary history | `w10-summary-history-*` |
| P10 | A recording's summary on the phone | `p10-a-recording-s-summary-on-the-phone-*` |
| P11 | Summary still being made | `p11-summary-still-being-made-*` |
| P12 | Copy and share on the phone | `p12-copy-and-share-on-the-phone-*` |
| W11 | Recordings, with a Summary column | `w11-recordings-with-a-summary-column-*` |
| W12 | Settings › Summaries, for an admin | `w12-settings-summaries-for-an-admin-*` |
| W13 | Settings › Summaries, for everyone else | `w13-settings-summaries-for-everyone-else-*` |
| W14 | Settings › Summary templates | `w14-settings-summary-templates-*` |
| W15 | Editing a template | `w15-editing-a-template-*` |
| W16 | Your default: a fixed template or Detect | `w16-your-default-a-fixed-template-or-detect-*` |
|  | How Detect works (diagram) | `detect-*` |
|  | States | `states-*` |

## Decisions

Settled by Joel on 2026-12-05 in the Lavish review. They are recorded on SCR-3 in ShipLean.

| # | Question | Answer |
|---|---|---|
| D1 | Which LLM do summaries use before SCR-6? | One server-wide OpenAI-compatible endpoint (base URL, key, model) |
| D2 | Where does the summary go on the web recording page? | Above the transcript, and it can be folded away |
| D3 | When is a summary made? | Automatically after upload, with a server switch to turn it off |
| D4 | What does Regenerate do to hand edits? | Makes a new version. Earlier ones stay in History and can be restored |
| D5 | Custom templates: in this feature or later? | Joel: in SCR-3. A place to manage the prompt templates (Settings › Summary templates) |
| D6 | Whose default template is it? | Joel: per person, either a fixed template or Detect (stage 1 reads about the first 10% to pick the type, stage 2 summarises in a fresh context window) |
| D7 | What can you do with a summary on the phone? | Read, copy and share. Edit and regenerate on the web |
| D8 | How do you edit a summary, and are action items tasks? | One Markdown text box. Action items are plain text with an owner |
| D9 | What language is the summary in? | The same language as the transcript |
| D10 | Do points link back to the moment they came from? | Yes: every point, decision and action item has a time |
| D11 | What is sent to the model? | The transcript text with its segment times, and the title. Never audio |
| D12 | Where is the endpoint set? | In Settings by an admin. Environment variables, if set, win and lock the fields |

## Open questions

Q12–Q20 came with template management and Detect, added after Joel's review. They wait for his answers in the HTML page.

| # | Question | Recommended |
|---|---|---|
| Q12 | Who can make and edit templates? | Admins edit server templates. Everyone can make their own |
| Q13 | How much of the transcript does Detect read? | The first 10%, at least 3 and at most 10 minutes. All of it if it's shorter |
| Q14 | Can Detect choose custom templates? | Yes: any template you can use that's in Detect, judged on its "when to use it" |
| Q15 | What happens when Detect isn't sure? | Below 60%: summarise with General, mark it "Not sure", and offer the top two |
| Q16 | Are Voice note and General built-in templates? | Yes: six built-ins (Meeting, Interview, Lecture, 1:1, Voice note, General) |
| Q17 | Can admins change the built-in templates? | Yes, in place, marked "Changed", with Reset to built-in. Upgrades never overwrite a change |
| Q18 | When a template changes, what happens to summaries made with it? | Nothing. They say "made with an older version" next to Regenerate |
| Q19 | How free is a template's prompt? | Sections plus instructions. ScribeWorks adds the format, times and language |
| Q20 | What do people get before they choose? | Detect |

## Regenerating the PNGs

[`../shoot-mockups.mjs`](../shoot-mockups.mjs) renders every frame, the diagram and the states in both themes. It needs `playwright-core` and a Chromium binary:

```bash
npm i --prefix /tmp/pw playwright-core@1.62.0 && cp design/shoot-mockups.mjs /tmp/pw/
CHROME=<path to chrome-headless-shell or chromium> node /tmp/pw/shoot-mockups.mjs $PWD/design/scr-3-summaries/scr-3-summaries-mockups.html
```
