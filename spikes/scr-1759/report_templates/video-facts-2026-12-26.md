# Facts for the results video (SCR-1759)

The video is in dark mode, read by one voice, and says plainly that most ideas did not work. Use invented words and lines only. No meeting audio and no meeting words. "Source" is a file in the run folder.

The story to tell: an idea can look good on the recordings it was built on and fail on recordings it has never seen.

| # | Say it like this | Sample | Source |
|---|---|---|---|
| A | "We tested seven ideas. No change to transcripts passed. One thing is worth building: a test for our own code." | Seven ideas | verdicts/, together.json |
| B | "On the recordings we tuned on, a second try brought back {{e.tune.back}} of {{e.tune.speech}} empty phrases. On new ones, {{e.back}} of {{e.speech}}." | {{e.tune.speech}} and {{e.speech}} phrases | empty/tune.json, empty/prove.json |
| C | "The mark was {{e.limit}}% and it reached {{e.share}}%. Most empty phrases were too quiet for the rule to even try: {{e.skipped}} of {{e.speech}}." | {{e.speech}} phrases | empty/prove.json |
| D | "Listening to the gaps again looked worth {{p.tune.int}} points on our own meetings. On new meetings it was {{p.gain}}, and we wanted {{p.bar}}." | {{p.filled}} filled gaps, {{p.n}} new meetings | results/gaps/repeat.json, verdicts/SCR-1753.json |
| E | "It is too small to judge, and the words it added were wrong more often than the app's own. Our advice is not to build this version." | {{p.filled}} gaps on new meetings, {{p.min}} needed; {{k.filled}} on locked | verdicts/SCR-1753.json, together.json |
| F | "On tuning recordings, cutting stuck repeats removed {{m.tune.removed}} of {{m.tune.n}} and cut nothing real. On new ones it removed {{m.removed}} of {{m.n}} and cut a word someone really said." | {{m.tune.n}} tuning loops, {{m.n}} new loops | results/made-up-lines/tune.json, figures.json |
| G | "On new Thai sessions, keeping similar voices apart took Thai speaker error from {{v.spk.app}}% to {{v.spk.rule}}%." | {{v.th.n}} new Thai sessions | baseline.json, verdicts/SCR-1751.json |
| H | "But Thai words got worse, from {{v.th.app}}% wrong to {{v.th.rule}}%. So we don't build it." | {{v.th.n}} new Thai sessions | baseline.json, verdicts/SCR-1751.json |
| I | "Telling a cloud model your words helps: {{c.right.none}} of {{c.n}} terms right without the list, {{c.right.list}} with it." | {{c.recordings}} public recordings | vocabulary/score.json |
| J | "It also wrote more listed words that nobody said: {{c.inv.list}} against {{c.inv.none}}." | {{c.n}} judged terms | vocabulary/score.json |
| K | "A check for looping clean-up lines caught {{l.refused}} of {{l.total}}. The mark was all of them." | {{l.total}} lines, many made by us | results/cleanup/shares.json |
| L | "The speaker test caught all {{t.bad}} rules we broke on purpose, in {{t.seconds}} seconds once built." | {{t.n}} public recordings | verdicts/SCR-1757.json |
| M | "English, with Parakeet and one distant microphone: today's app had {{a.en}} of 100 words wrong, missing or added on {{a.new.en.n}} new meetings, and {{k.en.of100}} on {{k.en.n}} locked ones. Other people in other rooms, so this is not the app getting better." | {{a.new.en.n}} and {{k.en.n}} meetings | baseline.json, together.json |
| N | "With the Thai model: {{a.th}} of 100 characters on {{v.th.n}} new sessions, and {{k.th.of100}} on {{k.th.n}} locked ones." | {{v.th.n}} and {{k.th.n}} sessions | baseline.json, together.json |

Results that did not work: B and C, D, F, H, K.

Invented examples to show on screen: an empty line where someone said "Let's move the review to Friday." A loop such as "see you see you see you see you". A list word "Priya Nandakumar" written where nobody said it.
