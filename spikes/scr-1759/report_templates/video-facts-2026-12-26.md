# Facts for the results video (SCR-1759)

The video is in dark mode, read by one voice, and says plainly that most ideas did not work. Use invented words and lines only, and label every example "Invented example". No meeting audio and no meeting words. Leave item keys and meeting ids out of the video. "Source" is a file in the run folder.

Say "new" only as new to our settings. The speech model may have been trained on some of these meetings (see Limits in the results).

The story to tell: two ideas looked good because we first tried them on our own meetings. On public meetings the gain was small, and it was just as small on the public ones we tuned on.

| # | Say it like this | Sample | Source |
|---|---|---|---|
| A | "We tested seven ideas. No change to transcripts passed. One thing is worth building: a test for our own code." | Seven ideas | verdicts/, together.json |
| B | "On our own tuning meetings, a second try brought back {{e.own.back}} of {{e.own.speech}} empty phrases. On public meetings it brought back {{e.pub.back}} of {{e.pub.speech}} while we were tuning, and {{e.back}} of {{e.speech}} on new ones." | {{e.own.speech}}, {{e.pub.speech}} and {{e.speech}} phrases | empty/tune.json, empty/prove.json |
| C | "The mark was {{e.limit}}% and it reached {{e.share}}%. The rule only retries a phrase with at least a second of voice, and {{e.skipped}} of the {{e.speech}} held less. Of the {{e.tried}} it tried, {{e.back}} came back." | {{e.speech}} phrases | empty/prove.json |
| D | "Listening to the gaps again gained {{p.own}} points of agreement with another recorder on our own meetings. Against the transcripts of public meetings it gained {{p.pub}} while we were tuning and {{p.gain}} on new ones. We wanted {{p.bar}}." | {{p.own.filled}}, {{p.pub.filled}} and {{p.filled}} filled gaps | results/gaps/tune.json, verdicts/SCR-1753.json |
| E | "We needed {{p.min}} filled gaps to judge it and got {{p.filled}}, so by our own rules it stays open. On the locked meetings, {{k.unmatched.share}}% of the words it added ({{k.unmatched}} of {{k.added}}) are not in the transcript, against {{k.own}}% of the app's own words. Our advice is not to build this version." | {{k.added}} added words | verdicts/SCR-1753.json, together.json |
| F | "When a model gets stuck and repeats a phrase, the rule cuts it to two. It did that for {{m.tune.removed}} of {{m.tune.n}} loops on tuning recordings, and for {{m.removed}} of {{m.n}} on new recordings and quiet clips. That is {{m.share}}%, and we asked for {{m.bar}}. It also cut one word someone really said." | {{m.tune.n}} and {{m.n}} loops | results/made-up-lines/tune.json, figures.json |
| G | "On new Thai sessions, keeping similar voices apart took speaker error from {{v.spk.app}}% to {{v.spk.rule}}%." | {{v.th.n}} new Thai sessions | baseline.json, verdicts/SCR-1751.json |
| H | "But the Thai text got worse: from {{v.th.app}} to {{v.th.rule}} wrong characters in every hundred. We allowed one more, so we don't build it." | {{v.th.n}} new Thai sessions | baseline.json, verdicts/SCR-1751.json |
| I | "Telling a cloud model your words helps. Words from the lists were said {{c.n}} times: it got {{c.right.none}} right without the list and {{c.right.list}} with it. That is {{c.gain}} points more, and we asked for {{c.bar}}." | {{c.recordings}} public recordings, {{c.terms}} listed terms, {{c.n}} times said | vocabulary/score.json |
| J | "It also wrote listed words where nobody said them: {{c.inv.list}} times with the list, {{c.inv.none}} without. These are extra words, not a share of the words said." | {{c.recordings}} public recordings, {{c.terms}} listed terms | vocabulary/score.json |
| K | "A check for looping clean-up lines caught {{l.refused}} of {{l.total}}. The mark was all of them." | {{l.total}} lines, {{l.script}} made by us | results/cleanup/shares.json |
| L | "The speaker test caught all {{t.bad}} rules we broke on purpose, in {{t.seconds}} seconds once built." | {{t.n}} public recordings | verdicts/SCR-1757.json |
| M | "English, with Parakeet and one distant microphone: today's app had {{a.en}} of 100 words wrong, missing or added on {{a.new.en.n}} new meetings, and {{k.en.of100}} on {{k.en.n}} locked ones. Other people in other meetings, so this is not the app getting better." | {{a.new.en.n}} and {{k.en.n}} meetings | baseline.json, together.json |
| N | "With the Thai model: {{a.th}} of 100 characters on {{v.th.n}} new sessions, and {{k.th.of100}} on {{k.th.n}} locked ones." | {{v.th.n}} and {{k.th.n}} sessions | baseline.json, together.json |

Results that did not work: B, C, D, E, F, H, I, J and K.

Invented examples to show on screen: an empty line where someone said "Let's move the review to Friday." A loop such as "see you see you see you see you". A list word "Priya Nandakumar" written where nobody said it.
