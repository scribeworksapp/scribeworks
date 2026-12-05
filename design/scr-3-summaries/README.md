# SCR-3 mockups: summaries of each recording

A summary on each recording: overview, key points, decisions and action items, made by the server's one OpenAI-compatible endpoint (SCR-3 D1). The summary sits above the transcript on the W2 page, and can be edited, regenerated with another template, and rolled back.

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
|  | States | `states-*` |

## Open questions

Open. Q1–Q12 wait for Joel's answers in the HTML page; they become SCR-3 D2 and on.

| # | Question | Recommended |
|---|---|---|
| Q1 | Where does the summary go on the web recording page? | Above the transcript, and it can be folded away |
| Q2 | When is a summary made? | Automatically after upload, with a server switch to turn it off |
| Q3 | What does Regenerate do to hand edits? | Makes a new version. Earlier ones stay in History and can be restored |
| Q4 | Custom templates: in this feature or later? | Later. The four built-in ones now, with their instructions viewable |
| Q5 | Whose default template is it? | Each person's, falling back to the server's (Meeting) |
| Q6 | What can you do with a summary on the phone? | Read, copy and share. Edit and regenerate on the web |
| Q7 | How do you edit a summary, and are action items tasks? | One Markdown text box. Action items are plain text with an owner |
| Q8 | What language is the summary in? | The same language as the transcript |
| Q9 | Do points link back to the moment they came from? | Yes: every point, decision and action item has a time |
| Q10 | What is sent to the model? | The transcript text with its segment times, and the title. Never audio |
| Q11 | Where is the endpoint set? | In Settings by an admin. Environment variables, if set, win and lock the fields |

## Regenerating the PNGs

[`../shoot-mockups.mjs`](../shoot-mockups.mjs) renders every frame, the diagram and the states in both themes. It needs `playwright-core` and a Chromium binary:

```bash
npm i --prefix /tmp/pw playwright-core@1.62.0 && cp design/shoot-mockups.mjs /tmp/pw/
CHROME=<path to chrome-headless-shell or chromium> node /tmp/pw/shoot-mockups.mjs $PWD/design/scr-3-summaries/scr-3-summaries-mockups.html
```
