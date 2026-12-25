# SCR-1755: how the values are chosen, and how a refused line is judged

Written before the guard met any clean-up reply.

## The values

Candidates: negations `none` (none against some), `number` (same number), `set` (same set); length factor 1.5, 2 or 3 and
extra 20, 40 or 80 characters. Polished gets no negation rule in the chosen guard, as it gets no figure rule today; what the
rule would refuse there is counted and reported.

A candidate is allowed only if it

1. keeps the four good pairs of the brief ("No, no, we don't" to "We don't", "can not" to "cannot", a changed apostrophe, a
   Thai line that lost only fillers),
2. refuses every made-up line that lost its only negation, English and Thai, and
3. refuses every runaway loop made by the script, and both saved replies with the real internal one.

Among the allowed ones, on the replies of `tune` and `check` only: the fewest wrongly refused Light lines, public lines
judged by hand as below. Then the most natural loops refused. Then the values of the brief (factor 2, extra 40). Between
negation variants that still tie, the one that refuses more lines with two negations that lost one.

## What a loop is

The bar counts runaway loops: the made ones (a word, a phrase, a sentence or several lines repeated until about 1,000
characters (short) or 10,000 characters (long) have been added), the two saved replies with the real internal loop, and the natural ones. That is what the
models on this host do when they do not stop. A unit said six
times in a row (the made-up line rule of SCR-1756 calls that a repeat) is counted apart as a "brief repeat" and is not part of
the bar. The length rule misses most brief repeats on long lines, and the results say so.

## Wrongly refused, or really bad

Only a line that today's check keeps and the new guard refuses is judged. It is read as the pair (raw, clean).

- **Really bad** (a right refusal): the clean line says something else than the raw line. A statement, question or order
  turns round, or a "not" that carried meaning is gone or added. Or the clean line holds words that were not said in this
  line: text from another line, a continuation, a repeat that the raw line does not have, or a translation.
- **Wrongly refused:** the clean line says the same thing. The changes are only punctuation, case, fillers, stutters and
  repeats, spelling and contractions, or a fixed mishearing that leaves the meaning as it was. A reader of either line would
  take away the same thing.
- **Unclear counts as wrongly refused.** That includes a raw line too broken to say what it meant.

A natural loop is a line from a reply that was cut off at its cap, whose clean line says a unit six times or more in a row for
at least 30 characters more than the raw line does (the raw line may already stutter: the speech engine loops too). It is
counted apart, as a loop the guard should refuse, and is in neither the good lines nor the judged ones. A clean line with such
a repeat from a reply that ended by itself is an ordinary line, judged like any other. The other lines of a cut-off reply are
ordinary lines too.

Changed after the first `choose` run, before the freeze and with no line of `new` read: the first wording asked for a unit the
raw line did not have, which missed four of the five lines of `tune` and `check` that ran on, because their raw line already
stuttered the same unit.

## The share

Wrongly refused newly, divided by the Light lines that today's check keeps, less the cut-off lines and the ones judged really
bad. A line that is not refused is counted as good without being read. Lines the model skipped and lines today's check
refuses are shown in the funnel and are in neither number.

## Added after the judging run (the conductor's ruling)

Lines of a cut-off reply are not counted as good lines, whatever they hold. The share is shown with and without them. The guard
and its values did not change.

## The loop mark, after the review

"What a loop is" above left the brief repeats out of the bar. protocol.md says every loop is refused and names no smaller
meaning, and the narrower one was written by the tester. The review and the conductor's ruling put them back: the loop mark
counts every looping line, so the verdict is worked out with the brief repeats in it. The guard did not change.
