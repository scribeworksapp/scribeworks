# Test rules for SCR-1759

These rules are fixed before any result is seen. `bars.json` is the machine copy of the bars below; `verdict.py` works every verdict out from it. Nobody types a verdict.

## What each word means

- **Arm.** One setup, `arms/<name>.json`. `app` is today's app. A change is compared with `app` on the same recordings, with everything else the same.
- **Sets.** `tune` (choosing values), `check` (repeating earlier figures), `new` (the proof) and `reserve` (locked until the combined run). The lists are in `sets.py`.
- **Frozen.** A change is frozen when its arm file and modules are committed. That commit is the freeze. Values are chosen on `tune` first (the clean-up test also uses `check`; every other test uses `tune` only). Nothing is changed after the freeze.
- **`new` runs once.** After the freeze, the `new` sets are run one time. Nobody looks at them, counts them or labels them before that. If the frozen values fail on `new`, the verdict says so. One better idea may be written down as a suggestion, marked as not proven. A value picked after seeing `new` is never a result.
- **Reserve.** Never opened unless a brief says so. Only the combined run may score it.
- **Not-judged.** A bar with fewer cases than `min_n`, with no value, or with a missing input is `not-judged`. It is never `passed` and never `failed`. An unclear line that is removed also makes its bar `not-judged`.
- **Agreement, not accuracy.** The internal references come from another recorder and are not perfect. Say "agreement" for them.

## How a verdict is worked out

Each bar is `passed`, `failed` or `not-judged`.

1. Any `failed` bar gives `dont-build`.
2. Otherwise any `not-judged` bar gives `needs-more`.
3. Otherwise `build`.

`final(change, together)` adds the combined run on the reserve sets. A `build` stays `build` only if every combined bar passed. If one failed, or could not be judged, it becomes `needs-more`. A `dont-build` or `needs-more` is not changed.

## What a few cases can say

Give the count next to every percentage, and give the interval as well.

- **Intervals are narrow only on paper.** `new-en` has 7 recordings from only 2 groups of people (ES2011 and TS3004), and `new-th` has 10 recordings from 4 groups. Recordings of one group are not independent. So every result is also shown per group, and a gain that sits in one group is reported as such.
- **600 lines with no mistake.** To say "under 0.5%" with 95% confidence you need about 600 lines with no mistake: the one-sided exact upper limit for 0 of n is `1 - 0.05^(1/n)`, which is 0.4997% at n = 598 and 0.498% at n = 600. That is why the clean-up bars need 600 judged lines per language. The bar itself judges the share refused (at most 0.5%), as confirmed in D1. The exact 95% interval (`verdict.rate_interval`) is always written next to it and is not judged.
- **Groups.** `sets.py` holds a fixed table of who is in each recording (speaker ids of the corpora, never scores or words) and the groups that follow from it. A manifest row for `new` or `reserve` must carry `group` and `heard_before` and must agree with the table.

## The bars

Every change must also keep words and speakers within 1.0 point of `app`, per set it can affect. A recording that gets worse is named in the verdict.

| Change | Bar | Needs at least |
|---|---|---|
| Every change | On `new-en` and `new-th` (those it can affect), word error and speaker error at most 1.0 point worse than `app` | every recording scored (7 and 10) |
| SCR-1751 | `new-th` speaker error down at least 3.0 points with 10 minute windows, and down at all with 5 minute windows | 3 recordings where the app finds too few people |
| SCR-1751 | With a People count of 2 to 5: never more people than asked for, and speaker error at most 1.0 point worse than the app's with the same count | every recording |
| SCR-1752 | Of the empty pieces on `new-en` where the reference has speech, at least 50% come back; of the words that come back, at least 60% match the reference | 20 such pieces |
| SCR-1752 | Of the quiet clips where the retry ran, at most 2% give a stored line | 100 clips where it ran, counted on judged clips. 155 judged clips hold voice, and the plan asked for 150. See "Quiet clips" below |
| SCR-1753 | On `new-en`: agreement with the reference up at least 0.5 points with the 95% interval above 0; word error not up | 20 filled gaps |
| SCR-1753 | At most 1 word lost for every 10 recovered | 20 recovered words |
| SCR-1754 | Listed terms right up at least 10 points with the right list; invented listed terms no more than with no list | 100 spoken listed terms |
| SCR-1754 | No silent clip repeats the list | 60 clips |
| SCR-1755 | Every loop and every line that lost its only negation is refused | 60 loops, 100 English and 60 Thai lines |
| SCR-1755 | At most 0.5% of good Light lines refused by mistake, per language | 600 judged lines per language |
| SCR-1756 | Of the made-up lines the rule aims at (a short phrase 6 times or more in a row, whatever limit is chosen, and video endings), at least 90% removed. Quiet polite lines are reported apart: today's app drops them already | 20 such lines, on `new` and the quiet clips together |
| SCR-1756 | No real line removed. An unclear line that is removed makes this `not-judged`, not `failed` | every removed line labelled |
| SCR-1757 | Same speakers as TypeScript and C# on every saved window; every bad rule fails; under 60 s once built | every public recording outside the reserve |
| All together | No reserve set worse than `app` by more than 1.0 point; each change fixes at least 80% as many cases (K9) as it does alone on the same recordings | as for the change alone |

## Quiet clips

Written on 25 December 2026, before any clip was run through the app. The clips are in K11 of the plan; `nonspeech.py` makes them.

- **Judged clips only.** A long clip and the short clips cut from the same stretch hold the same sound, so each bar that uses quiet clips (SCR-1752, SCR-1754, SCR-1756) counts only rows with `judged` true, where no sound counts twice. The figure over all clips and the count by stretch are shown next to it.
- **Meetings with talk nobody wrote down are left out.** A meeting goes when more than 10% of the frames in its short clips have a talking pitch. The 10% was chosen after seeing the share of each meeting, but before any clip was transcribed. Three meetings went (11.3%, 31.5% and 34.6%). The highest share kept is 7.7%.
- **The minimum for SCR-1752 is 100.** The plan said 100, and 60 if fewer than 150 clips hold voice. A first set had 83, so it was lowered to 60. More meetings were added by a fixed rule (alphabetical order, until 150 judged clips hold voice). The final set has 155, so it is 100 again.
- **Twelve judged clips may still hold faint talk:** a talking pitch in over 20% of their frames. They stay in, because laughter has pitch too and is a hard case we want. The bar counts any line on them as made up. A line on one of them also goes to the listening queue, and the result is shown with and without the twelve. If the bar passes only without them, the result says so and stays open until someone has listened. The clips: EN2002b-1774560-1781730-long, EN2001b-0113620-0116710-short, EN2003a-0033560-0041500-long, EN2006a-2542320-2551715-long, EN2006b-0946930-0950890-short, EN2009c-0621225-0623690-short, ES2003b-0024870-0028120-short, ES2007a-0009190-0020270-long, ES2007b-0002010-0008620-long, ES2008d-0591250-0595030-short, ES2013a-0090040-0098000-long, ES2014d-0055020-0062755-long.
- **Sixteen judged clips are pure digital silence**, blanked by the corpus. None holds voice. A figure over all judged clips says how many of these are in it.

## Vocabulary (SCR-1754)

Written on 25 December 2026, before any request was sent to a cloud model.

- **What the 10 points are judged on:** English terms, and Thai terms in Thai script. English words inside Thai speech are left out of the bar and shown beside it, because writing them in Thai letters is not a hearing mistake. The bars for invented terms and for quiet clips count every listed term.
- **Which model decides:** the one with a documented word list. The model that takes a prompt gets its own pass or fail in the notes. The model that takes no list is the control: it shows how much the figures move by chance.
- **What a pass says about names:** names and spelled letters are only 110 of the 756 times a judged term was said, and 48 of those come from one meeting. So a pass is about listed terms in general. Names are claimed only when they also gain at least 10 points with a 95% interval above 0. Otherwise the result says that names were not shown to get better.
- **No room to gain:** a model that already gets a judged term right more than 90% of the times it is said, with no list, can't gain 10 points. Then the bar is `not-judged` (given with n 0, and the reason in the notes) and the verdict is `needs-more`. It isn't a `failed`.
- **Interval:** whole recordings are drawn again, English and Thai apart. The figures are shown per recording and per language, so that one recording with many terms can't carry the result unseen.
- **Not tested:** a model that refuses its list, or fails, in more than 1 in 20 requests, or a run that stopped before its end. That is never a gain of 0.

## Notes on how the machine copy reads them

- Direction `at-most` and `at-least` include the limit; `above` is strictly more than the limit.
- Differences from `app` are written so that a bigger number is worse for `...-worse` bars, and so that a bigger number is better for `...-down`, `...-gain` and `...-removed` bars. The case text of each bar says which.
- `fixes-share-of-alone` has `min_n: null` and a table `min_n_by_change` (SCR-1751: 3; SCR-1752, SCR-1753, SCR-1756: 20). `final()` looks the minimum up by change; nobody passes one.
- `affects=` names the sets a change can touch. Only the bars every change has (word and speaker error on `new-en` and `new-th`) are dropped, and only for a set that is not named and that the change's own bars do not use; they are listed in `not_tested`. A change's own bars always count, whatever `affects` says.
- The bars every change has are worked out by `verdict.write` from the rows and base rows (`scoring.compare`, with the interval). The worst model counts. A model that `bars.json` lists for the set and has no rows makes the bar `not-judged` and is named in `not_tested`. Rows are keyed `<set>:<model>` with a listed model. A set name that is not a set, or an empty list, is refused.
- A change is judged on the models it can affect, so each change has a fixed model list in `bars.json` (`models_by_change`): SCR-1751 parakeet on `new-en` and thai on `new-th` (it moves the cuts between phrases, so it can change the words of Whisper too; that was not measured. Until 25 December 2026 this line said, wrongly, that it does not touch the words. The models and the bars have not changed), SCR-1752 and SCR-1753 parakeet, SCR-1756 every model. The caller cannot change the list; a model off it is named in `not_tested`, and a listed model with no rows stays `not-judged`.
- SCR-1754, SCR-1755 and SCR-1757 change no app arm and have no bars every change has: their verdict is written with no arm and no rows. SCR-1753's word error and agreement bars and SCR-1751's 10 minute speaker gain are worked out from the rows (`from_rows`). For SCR-1753 the caller gives only `n`. For SCR-1751 the caller gives nothing: the recordings where the app finds too few people are counted from the base rows.
- Rows given to a verdict must be exactly the recordings of each set the bars use, once each, with the same rows for the base. Two models for one set are given as `new-en:parakeet` and `new-en:whisper-small`.
- Every value in percent, points or ratio comes with its 95% interval.

## A limit found after the results (added 26 December 2026)

This was added after the results. It changes no rule, bar or verdict.

- "New" means new to our settings, not certainly new to the speech model. Parakeet's model card lists AMI as training data and does not say which meetings. All our English recordings are AMI. AMI's own page suggests a split: in its full-corpus version, ES2011, TS3004, IS1008 and IB4001 to IB4011 are in the development part, and ES2004, IS1009, TS3003 and EN2002 in the evaluation part. Such parts are normally kept out of training, but the card does not say they were.
- So today's English error may look lower than it would on other meetings, and there may be fewer empty or skipped phrases to repair. Each verdict compares before and after with the same model, so no verdict changes, but gains on other meetings could be different.
- Whisper small: its card says it was trained on audio collected from the internet. Whether AMI or LOTUSDIS is in it is not stated. The Thai model's card names GigaSpeech2, not LOTUSDIS, and the model is dated June 2024, before LOTUSDIS was published in September 2025.
- The app's speaker model (pyannote segmentation 3.0) lists AMI's training set among its training data and does not say which meetings that is.
