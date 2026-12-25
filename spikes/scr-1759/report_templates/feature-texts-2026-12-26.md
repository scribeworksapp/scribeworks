# Texts to post, drafts (SCR-1794)

Nothing here has been posted. Post after results-2026-12-26.md is on SCR-1759.

## Comment and status line on SCR-1751

**Comment:** Final: the verdict above stands. All seven side by side: results-2026-12-26.md on SCR-1759.

**Status:** Tested on new recordings: don't build as tested. Thai words got worse.

## Comment and status line on SCR-1752

**Comment:** Final: the verdict above stands. All seven side by side: results-2026-12-26.md on SCR-1759.

**Status:** Tested on new recordings: don't build as tested. Too few empty phrases come back.

## Comment and status line on SCR-1753

<!-- locked: start -->
**Comment:** Skipped words: {{verdict:SCR-1753}}, by the rules we fixed beforehand, because the new recordings gave {{p.filled}} filled gaps and the rule asks for {{p.min}}. Our advice is not to build this version. It gained {{p.gain}} points on the new recordings and {{k.agree}} on the locked ones, where {{k.filled}} gaps were filled. That is less than a third of the {{p.bar}} we asked for, and even the top of both ranges is only about half of it. On the locked meetings {{k.unmatched}} of the {{k.added}} added words ({{k.unmatched.share}}%) are in no reference, against {{k.own}}% of today's own words. All seven side by side: results-2026-12-26.md on SCR-1759.
<!-- locked: end -->

**Status:** Tested: needs more. Our advice is not to build this version.

## Comment and status line on SCR-1754

**Comment:** Final: the verdict above stands. All seven side by side: results-2026-12-26.md on SCR-1759.

**Status:** Tested: don't build as tested. The list helps, but below the mark and with more invented terms.

## Comment and status line on SCR-1755

**Comment:** Final: the verdict above stands. All seven side by side: results-2026-12-26.md on SCR-1759.

**Status:** Tested: don't build as tested. Short repeats get through.

## Comment and status line on SCR-1756

**Comment:** Final: the verdict above stands. All seven side by side: results-2026-12-26.md on SCR-1759.

**Status:** Tested on new recordings: don't build as tested. It cut a real word.

## Comment and status line on SCR-1757

**Comment:** Final: the verdict above stands. All seven side by side: results-2026-12-26.md on SCR-1759.

**Status:** Tested: build. Q2 (where voice prints are kept) comes first.

## Descriptions to correct (refine_work_item, nothing else changed)

Note for each: "Corrected after the test in SCR-1759."

**SCR-1752.** Replace the bullet that begins "One known cause is a sherpa-onnx bug" with:

- A newer engine, sherpa-onnx 1.13.5, does not fix this. On the new public recordings it left {{eng.still}} of the {{eng.speech}} empty phrases empty.

**SCR-1753.** Replace the bullet that begins "A few words were lost as well" with:

- The earlier study counted some words as lost: {{p.old.lost.check}} against {{p.old.back.check}} recovered on the held-out meetings, {{p.old.lost.tune}} against {{p.old.back.tune}} on the tuning ones. All {{p.old.lost}} are still in the text; the scorer paired them differently.

**SCR-1754.** Replace the bullet that begins "This has not been tested yet" with:

- Tested in SCR-1759 on public recordings. Listed terms were said {{c.n}} times; the model got {{c.right.list}} of those right with the list and {{c.right.none}} without. It wrote a listed word where nobody said it {{c.inv.list}} times with the list, {{c.inv.none}} without.

**SCR-1756.** In the table of counts, and in the bullet that begins "Some of the", the counts of repeats and polite phrases are replaced. Counted with one written method: {{m.places.repeat}} stuck repeats, {{m.places.polite}} polite lines and {{m.places.ending}} video ending.

## SCR-1758

Change the line "Evidence as of 24 December 2026, before SCR-1759." to "Evidence as of 26 December 2026, after the tests in SCR-1759."

Replace only the cell under "Evidence so far" in each row. The Change column and the links stay.

| Row | New evidence cell |
|---|---|
| SCR-1751 | {{verdict:SCR-1751}}: Thai speaker error {{v.spk.app}}% to {{v.spk.rule}}%, Thai text {{v.th.app}}% to {{v.th.rule}}% wrong |
| SCR-1752 | {{verdict:SCR-1752}}: {{e.back}} of {{e.speech}} empty phrases back |
| SCR-1753 | {{verdict:SCR-1753}}, advice not to build: gain {{p.gain}} points where {{p.bar}} was asked, {{p.filled}} gaps filled of {{p.min}} needed |
| SCR-1754 | {{verdict:SCR-1754}}: {{c.gain}} points more listed terms, {{c.invented.more}} more invented |
| SCR-1755 | {{verdict:SCR-1755}}: {{l.refused}} of {{l.total}} looping lines refused |
| SCR-1756 | {{verdict:SCR-1756}}: {{m.removed}} of {{m.n}} stuck loops removed, one real word cut |
| SCR-1757 | {{verdict:SCR-1757}}: caught all {{t.bad}} broken rules in {{t.seconds}} s |

## Decisions to record on SCR-1759 (one per change, the verdict recommended)

| Question | Recommended | Other choices |
|---|---|---|
| Build SCR-1751, keeping similar voices apart? Thai text went from {{v.th.app}}% to {{v.th.rule}}% wrong. | Don't build as tested | Test more; build |
| Build SCR-1752, retrying empty phrases? {{e.back}} of {{e.speech}} came back, mark {{e.limit}}%. | Don't build as tested | Test more; build |
| Build SCR-1753, listening to gaps again? Verdict needs more: gain {{p.gain}} where {{p.bar}} was asked. | Don't build this version | Test more; build |
| Build SCR-1754, sending the word list? {{c.gain}} points more terms, mark {{c.bar}}, and more invented. | Don't build as tested | Test more; build |
| Build SCR-1755, the clean-up checks? {{l.refused}} of {{l.total}} loops refused, mark all. | Don't build as tested | Test more; build |
| Build SCR-1756, removing made-up lines? {{m.share}}% of loops, mark {{m.bar}}%, and one real word cut. | Don't build as tested | Test more; build |
| Build SCR-1757, the speaker test? All {{t.bad}} broken rules caught in {{t.seconds}} s. | Build | Test more; don't build |
