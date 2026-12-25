# Texts to post, drafts (SCR-1794)

Nothing here has been posted. Each comment links to results-2026-12-26.md on SCR-1759 once that is attached.

## Comment and status line on SCR-1751

**Comment:** Verdict: {{verdict:SCR-1751}}. On {{v.th.n}} new Thai sessions, speaker error fell from {{v.spk.app}}% to {{v.spk.rule}}%, but word error rose from {{v.th.app}}% to {{v.th.rule}}%. The limit for words was {{v.th.limit}} point worse. The rule moves where phrases are cut. This came from the test on its own; there was nothing to run on the locked recordings. Details: results-2026-12-26.md on SCR-1759.

**Status:** Tested on new recordings: don't build as tested. Thai words got worse.

## Comment and status line on SCR-1752

**Comment:** Verdict: {{verdict:SCR-1752}}. {{e.back}} of {{e.speech}} empty phrases with speech came back ({{e.share}}%, mark {{e.limit}}%). {{e.skipped}} were never tried because they hold under 1 s of voice. A newer speech engine brought back {{eng.back}} of the same {{eng.speech}}. This came from the test on its own. Details: results-2026-12-26.md on SCR-1759.

**Status:** Tested on new recordings: don't build as tested. Too few empty phrases come back.

## Comment and status line on SCR-1753

<!-- locked: start -->
**Comment:** Skipped words: {{verdict:SCR-1753}}, by the rules we fixed beforehand, because the new recordings gave {{p.filled}} filled gaps and the rule asks for {{p.min}}. Our advice is not to build this version. It gained {{p.gain}} points on the new recordings and {{k.agree}} on the locked ones, where {{k.filled}} gaps were filled. That is less than a third of the {{p.bar}} we asked for, and even the top of both ranges is only about half of it. {{k.unmatched}} of the {{k.added}} added words ({{k.unmatched.share}}%) are in no reference, against {{k.own}}% of today's own words on the same meetings. Details: results-2026-12-26.md on SCR-1759.
<!-- locked: end -->

**Status:** Tested: needs more. Our advice is not to build this version.

## Comment and status line on SCR-1754

**Comment:** Verdict: {{verdict:SCR-1754}}. With the list, {{c.right.list}} of {{c.n}} listed terms were right, against {{c.right.none}} without: {{c.gain}} points, mark {{c.bar}}. It also wrote {{c.inv.list}} listed terms nobody said, against {{c.inv.none}}. Public recordings, a paid cloud service, {{c.usd}} USD. This came from the test on its own. Details: results-2026-12-26.md on SCR-1759.

**Status:** Tested: don't build as tested. The list helps, but below the mark and with more invented terms.

## Comment and status line on SCR-1755

**Comment:** Verdict: {{verdict:SCR-1755}}. {{l.refused}} of {{l.total}} looping lines were refused; the mark was all of them. The length limit alone caught the {{l.natural.more}} real loops that today's check misses, which is worth its own test and is not proven. This came from the test on its own; the server's model was not tried. Details: results-2026-12-26.md on SCR-1759.

**Status:** Tested: don't build as tested. Short repeats get through.

## Comment and status line on SCR-1756

**Comment:** Verdict: {{verdict:SCR-1756}}. {{m.removed}} of {{m.n}} stuck loops removed ({{m.share}}%, mark {{m.bar}}%) and {{m.real}} real word cut (mark none). Labels were corrected after the figures; without one of those corrections the first mark would pass, but the cut word fails it either way. This came from the test on its own. Details: results-2026-12-26.md on SCR-1759.

**Status:** Tested on new recordings: don't build as tested. It cut a real word.

## Comment and status line on SCR-1757

**Comment:** Verdict: {{verdict:SCR-1757}}. Phone and server code agreed on all {{t.n}} recordings, all {{t.bad}} broken rules were caught, and a run takes {{t.seconds}} s once built ({{t.build}} s to build). Q2 on voice prints needs an answer first. Details: results-2026-12-26.md on SCR-1759.

**Status:** Tested: build. Q2 (where voice prints are kept) comes first.

## Claims to correct in descriptions (with refine_work_item and a note)

- SCR-1756: "15" and "17" places. One written method gives {{m.places.repeat}} and {{m.places.polite}}.

## SCR-1758, "Evidence so far" column only

| Feature | Evidence so far |
|---|---|
| SCR-1751 | {{verdict:SCR-1751}}: Thai speaker error {{v.spk.app}}% to {{v.spk.rule}}%, Thai words {{v.th.app}}% to {{v.th.rule}}% wrong |
| SCR-1752 | {{verdict:SCR-1752}}: {{e.back}} of {{e.speech}} empty phrases back |
| SCR-1753 | {{verdict:SCR-1753}}, advice not to build: gain {{p.gain}} points where {{p.bar}} was asked, {{p.filled}} gaps filled of {{p.min}} needed |
| SCR-1754 | {{verdict:SCR-1754}}: {{c.gain}} points more listed terms, {{c.invented.more}} more invented |
| SCR-1755 | {{verdict:SCR-1755}}: {{l.refused}} of {{l.total}} looping lines refused |
| SCR-1756 | {{verdict:SCR-1756}}: {{m.removed}} of {{m.n}} stuck loops removed, {{m.real}} real word cut |
| SCR-1757 | {{verdict:SCR-1757}}: caught all {{t.bad}} broken rules in {{t.seconds}} s |

## Decisions to record on SCR-1759 (one per change, the verdict recommended)

| Question | Recommended | Other choices |
|---|---|---|
| Build SCR-1751, keeping similar voices apart? | Don't build as tested | Test more; build |
| Build SCR-1752, retrying empty phrases? | Don't build as tested | Test more; build |
| Build SCR-1753, listening to gaps again? (verdict: needs more) | Don't build this version | Test more; build |
| Build SCR-1754, sending the word list? | Don't build as tested | Test more; build |
| Build SCR-1755, the clean-up checks? | Don't build as tested | Test more; build |
| Build SCR-1756, removing made-up lines? | Don't build as tested | Test more; build |
| Build SCR-1757, the speaker test? | Build | Test more; don't build |
