# SCR-1605 mockups: tags on recordings, picked with the summary

Each person keeps their own list of tags in Settings › Tags. A tag has a name, a colour and a description of when it applies. When a recording is summarised, the owner's tags go to the model in the same call, and the model picks up to five that fit. The owner can add or remove tags by hand on the web and filter the recordings list by one tag. The phone shows tags and can't change them. MCP tools and the `summary.ready` webhook carry them too.

Open [`scr-1605-recording-tags-mockups.html`](scr-1605-recording-tags-mockups.html) in a browser to see every screen with its notes, in light or dark. The colour picker (W2), the tags on a recording (W5) and the list filter (W9) work there. The PNGs in `png/` show the same screens at 2×, in both themes. They were drawn from `main` at 31f5adc4. Names, words and figures are made up.

## Screens

| Screen | Name | PNG (light / dark) |
|---|---|---|
|  | How it works, with the request and the reply | `how-*` |
| W1 | Settings › Tags | `w1-settings-tags-*` |
| W2 | Adding a tag | `w2-adding-a-tag-*` |
| W2b | Editing a tag | `w2b-editing-a-tag-*` |
| W2c | Any colour stays readable | `w2c-any-colour-stays-readable-*` |
| W3 | Deleting a tag | `w3-deleting-a-tag-*` |
| W4 | Before the first tag | `w4-before-the-first-tag-*` |
| W4b | Settings › Summaries says tags are sent | `w4b-settings-summaries-says-tags-are-sent-*` |
| W5 | A recording with its tags | `w5-a-recording-with-its-tags-*` |
| W6 | Adding a tag by hand | `w6-adding-a-tag-by-hand-*` |
| W7 | A tag that isn't on the list yet | `w7-a-tag-that-isn-t-on-the-list-yet-*` |
| W8 | Regenerating the summary | `w8-regenerating-the-summary-*` |
| W9 | Recordings, with tags and a filter | `w9-recordings-with-tags-and-a-filter-*` |
| W10 | All, with recordings shared with Sam | `w10-all-with-recordings-shared-with-sam-*` |
| P1 | Tags at the top of the Summary tab | `p1-tags-at-the-top-of-the-summary-tab-*` |
| P3 | Tagged by hand, with no summary | `p3-tagged-by-hand-with-no-summary-*` |
|  | MCP tools and webhooks | `tools-*` |
|  | States S1 to S10 | `states-*` |
|  | Decisions | `decisions-*` |

## Decisions drawn

Q1 to Q18 were answered on 18 Dec 2026. On SCR-1605 in ShipLean, Q1 to Q6 are questions with the same numbers, and Q7 to Q18 are decisions D1 to D12.

| # | About | Answer |
|---|---|---|
| Q1 | When a summary is regenerated | The model's new choice replaces all tags, changes by hand included (W8) |
| Q2 | A new or changed tag, and old recordings | Nothing automatic. They get it at the next regenerate, or by hand |
| Q3 | Who sees the tags | Only the recording's owner (W10, S6) |
| Q4 | Limits | 50 tags a person, 200 characters a description (S8) |
| Q5 | Filtering the list | On the web, one tag at a time (W9) |
| Q6 | The phone | Shows tags, read only (P1, P3) |
| Q7 | Where tags go on the recording page | Under the line of facts below the title (W5) |
| Q8 | Tags in the recordings list | A Tags column with two tags and a count of the rest (W9) |
| Q9 | A warning before Regenerate replaces tags changed by hand | No, it just replaces them (W8) |
| Q10 | A tag list too long for a small model | The transcript gets less room, by the size of the list |
| Q11 | How many tags the model can pick | Up to 5. Tags added by hand aren't limited |
| Q12 | A tag with no description | Allowed. It's only for adding by hand, and the model never sees it (W1, W2) |
| Q13 | Making a tag from the recording page | Yes. Type the name and the Add a tag dialog opens (W7) |
| Q14 | Where tags go on the phone | At the top of the Summary tab (P1) |
| Q15 | Colours | Each tag has one, picked when you add or edit the tag (W2) |
| Q16 | MCP tools and webhooks | Both get tags in this Feature |
| Q17 | Which colours | Any colour, picked the way GitHub's labels are (W2) |
| Q18 | How much colour a tag shows | The whole tag is tinted |

## Still open

Both come from answers above that pull in different directions. They are Q7 and Q8 in SCR-1605's own list of questions.

| # | Question | Drawn as |
|---|---|---|
| Q19 | Does a regenerate remove a tag that has no description? (Q1 and Q12) | No. The model is never offered it, so it stays until the owner removes it (W8) |
| Q20 | Do server webhooks get the tags? (Q3 and Q16) | No. They go to the server's admins, so only a person's own webhooks carry tags |

## Tag colours

A tag stores the six-digit code that was picked. The pale version for light, the deep one for dark and the colour of the name are worked out from it, so any colour reads at 5:1 or better (`shades` in the page's script). The web and the phone need the same rule, or the server has to send the results.

## Not drawn

- How to measure whether the model picks well. The Feature suggests counting the tags people remove or add afterwards.
- Commas in tag names. The model's reply separates tags with commas, so names can't have one, or the reply needs another separator.
- A shared list of tags for the server, tags the model suggests, and CSV import and export. The Feature leaves them out.
- The docs that change: `docs/mcp.md`, `docs/webhooks.md`, `docs/summaries.md` and `docs/app-compatibility.md`.
