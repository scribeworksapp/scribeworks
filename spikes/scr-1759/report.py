"""SCR-1794: the results, the video facts and the Feature texts, with every figure read from the saved JSON.

    python report.py [--run <folder>] [--out <folder>]

A template writes a figure as {{name}}; FIGURES says which JSON file and path it comes from. No other digit may
stand in a template unless FIXED_WORDS allows it (keys, dates, names, and claims quoted from old descriptions).
"""
from __future__ import annotations

import argparse
import json
import os
import re
from pathlib import Path

CHANGES = tuple(f"SCR-{n}" for n in range(1751, 1758))
WORDS = {"build": "build", "dont-build": "don't build as tested", "needs-more": "needs more"}


class MissingVerdict(Exception):
    """A change has no verdict file. It is never written up as "not tested"."""


class Wrong(Exception):
    """A document says something other than what the JSON says."""


def run_dir() -> Path:
    return Path(os.environ.get("SCR1759_RUN") or Path.home() / "_REPOS/scr-1759-run")


# ---- reading a path -------------------------------------------------------------------------------------------
# "a/b/c" walks keys (and list numbers). "*" takes every value. "[k=v]" keeps the dicts where k is v.

def walk(data, path: str) -> list:
    found = [data]
    for part in path.split("/"):
        next_ = []
        for node in found:
            if part == "*":
                next_ += list(node.values() if isinstance(node, dict) else node)
            elif part.startswith("["):
                key, value = part[1:-1].split("=", 1)
                items = node.values() if isinstance(node, dict) else node
                next_ += [x for x in items if str(x.get(key)) == value]
            elif isinstance(node, list):
                next_.append(node[int(part)])
            else:
                next_.append(node[part])
        found = next_
    return found


# How a number is written.
FORMATS = {
    "int": lambda v: f"{round(v):,}",
    "f1": lambda v: f"{v:.1f}",
    "f2": lambda v: f"{v:.2f}",
    "abs1": lambda v: f"{abs(v):.1f}",
    "abs2": lambda v: f"{abs(v):.2f}",
    "share1": lambda v: f"{100 * v:.1f}",
    "share0": lambda v: f"{100 * v:.0f}",
    "usd": lambda v: f"{v:.2f}",
}


class Fig:
    """One figure: `path` in `file`, under the run folder. One value, a sum, a count or a weighted mean."""

    def __init__(self, file, path, fmt="int", how="one", weight=None):
        self.file, self.path, self.fmt, self.how, self.weight = file, path, fmt, how, weight

    def value(self, load):
        found = walk(load(self.file), self.path)
        if self.how == "sum":
            return sum(found)
        if self.how == "count":
            return len(found)
        if self.how == "wmean":
            weights = walk(load(self.file), self.weight)
            return sum(v * w for v, w in zip(found, weights, strict=True)) / sum(weights)
        if len(found) != 1:
            raise Wrong(f"{self.file}: {self.path} gives {len(found)} values")
        return found[0]


class Calc:
    """A figure worked out from other figures' raw values."""

    def __init__(self, op, a, b, fmt="int"):
        self.op, self.a, self.b, self.fmt = op, a, b, fmt

    def value(self, load):
        a, b = self.a.value(load), self.b.value(load)
        return {"+": lambda: a + b, "-": lambda: a - b, "%": lambda: 100 * a / b, "x": lambda: a * b}[self.op]()


def _verdict(change):
    return f"verdicts/{change}.json"


def bar(change, name, field="value", fmt="int"):
    return Fig(_verdict(change), f"bars/[name={name}]/{field}", fmt)


def low(change, name, fmt="f2"):
    return Fig(_verdict(change), f"bars/[name={name}]/interval/0", fmt)


def high(change, name, fmt="f2"):
    return Fig(_verdict(change), f"bars/[name={name}]/interval/1", fmt)


def words(change, side_file, key):
    """Pooled word error of a set, from its rows (errors over reference words)."""
    return Fig(side_file, f"{key}/*/error", "share1", "wmean", f"{key}/*/ref_tokens")


B = "baseline.json"
BASE_EN = "pooled/new-en:parakeet:w10"
BASE_TH = "pooled/new-th:thai:w10"
EMPTY = "empty/prove.json"
EMPTY_NEW = "pieces/[set=new-en]"
ENGINE = "results/SCR-1780/new.json"
CLIPS = "results/SCR-1780/clips.json"
GAPS = "results/gaps/prove.json"
FUNNEL = "results/gaps/funnel.json"
VOICE = "results/gaps/voice-variants.json"
VOC = "vocabulary/score.json"
SCRIBE = "models/keyterms"
WHISPER = "models/prompt"
SHARES = "results/cleanup/shares.json"
NEG = "results/cleanup/negations.json"
MADE = "results/made-up-lines/figures.json"
MADE_TUNE = "results/made-up-lines/tune.json"
TOGETHER = "together.json"
GAPS_TUNE = "results/gaps/tune.json"
FROZEN_GAPS = "table/gap-g800-p1500"
JUDGE = "results/cleanup/judge.json"


def together_rows(field):
    return Fig(TOGETHER, f"results/rows/together-SCR-1753/reserve-en:parakeet/*/vs_base/{field}", "int", "sum")


def locked_app(key, what, fmt="f1"):
    return Fig(TOGETHER, f"results/figures/app/{key}/all/{what}/value", fmt)


FIGURES = {
    # SCR-1751
    "v.spk.app": Fig(B, f"{BASE_TH}/speaker/error", "share1"),
    "v.spk.rule": Fig(_verdict("SCR-1751"), "sets/new-th:thai/*/speaker/error", "share1", "wmean",
                      "sets/new-th:thai/*/speaker/total"),
    "v.th.app": Fig(B, f"{BASE_TH}/error", "share1"),
    "v.th.rule": words("SCR-1751", _verdict("SCR-1751"), "sets/new-th:thai"),
    "v.th.worse": bar("SCR-1751", "word-error-worse-new-th", fmt="f1"),
    "v.th.limit": bar("SCR-1751", "word-error-worse-new-th", "limit", "f1"),
    "v.th.n": bar("SCR-1751", "word-error-worse-new-th", "n"),
    "v.en.n": bar("SCR-1751", "word-error-worse-new-en", "n"),
    "v.apart": Fig(_verdict("SCR-1751"), "options/join/options/apartSeconds"),
    "v.likeness": Fig(_verdict("SCR-1751"), "options/join/options/apartThreshold", "f1"),
    "v.found": Fig(_verdict("SCR-1751"), "sets/new-th:thai/*/speaker/people_found", how="sum"),
    "v.found.app": Fig(B, f"{BASE_TH}/speaker/people_found"),
    "v.real": Fig(B, f"{BASE_TH}/speaker/people_real"),
    # SCR-1752
    "e.back": Fig(EMPTY, f"{EMPTY_NEW}/back", how="sum"),
    "e.speech": Fig(EMPTY, f"{EMPTY_NEW}/speech", how="sum"),
    "e.share": bar("SCR-1752", "empty-pieces-back"),
    "e.limit": bar("SCR-1752", "empty-pieces-back", "limit"),
    "e.tried": Fig(EMPTY, f"{EMPTY_NEW}/speech_retried", how="sum"),
    "e.skipped": Calc("-", Fig(EMPTY, f"{EMPTY_NEW}/speech", how="sum"),
                      Fig(EMPTY, f"{EMPTY_NEW}/speech_retried", how="sum")),
    "e.words": Fig(EMPTY, f"{EMPTY_NEW}/words", how="sum"),
    "e.matched": Fig(EMPTY, f"{EMPTY_NEW}/matched", how="sum"),
    "e.tune.back": Fig("empty/tune.json", "empty-2s-8s/*/back", how="sum"),
    "e.tune.speech": Fig("empty/tune.json", "empty-2s-8s/*/speech", how="sum"),
    "e.clips": Fig(EMPTY, "noise/judged/ran"),
    "e.clip.lines": Fig(EMPTY, "noise/judged/lines"),
    "e.extra": Calc("%", Fig(EMPTY, f"{EMPTY_NEW}/extra_samples", how="sum"),
                    Fig(EMPTY, f"{EMPTY_NEW}/base_samples", how="sum"), "f1"),
    "e.n": bar("SCR-1752", "word-error-worse-new-en", "n"),
    "g.side": Fig(_verdict("SCR-1752"), "options/piece/0/options/sideS"),
    "g.total": Fig(_verdict("SCR-1752"), "options/piece/0/options/minTotalS"),
    "eng.back": Fig(ENGINE, "sets/new-en/pieces/back_speech"),
    "eng.speech": Fig(ENGINE, "sets/new-en/pieces/empty_speech"),
    "eng.newly": Fig(ENGINE, "sets/new-en/pieces/newly_empty"),
    "eng.other": Fig(ENGINE, "sets/new-en/pieces/filled_other_string"),
    # SCR-1753
    "p.before": Fig(GAPS, "sets/new-en/agree_before", "f2"),
    "p.gain": bar("SCR-1753", "agreement-gain", fmt="f2"),
    "p.after": Calc("+", Fig(GAPS, "sets/new-en/agree_before"), bar("SCR-1753", "agreement-gain"), "f2"),
    "p.low": low("SCR-1753", "agreement-gain"),
    "p.high": high("SCR-1753", "agreement-gain"),
    "p.bar": bar("SCR-1753", "agreement-gain", "limit", "f1"),
    "p.filled": bar("SCR-1753", "agreement-gain", "n"),
    "p.min": bar("SCR-1753", "agreement-gain", "min_n"),
    "p.recovered": Fig(GAPS, "sets/new-en/recovered"),
    "p.lost": Fig(GAPS, "sets/new-en/lost"),
    "p.n": bar("SCR-1753", "word-error-worse-new-en", "n"),
    "p.extra": Fig(GAPS, "sets/new-en/extra_share", "share1"),
    "p.added": Fig(GAPS, "sets/new-en/added"),
    "p.unmatched": Fig(GAPS, "sets/new-en/unmatched"),
    "p.dropped": Fig(FUNNEL, "new-en/dropped_words"),
    "p.tune.int": Fig("results/gaps/repeat.json", "tune-internal/agree_gain", "f2"),
    "p.tune.old": Fig("results/gaps/repeat.json", "tune-internal/earlier/gain/benchmark", "f2"),
    "p.old.lost.tune": Fig("results/gaps/repeat.json", "tune-internal/earlier/lost"),
    "p.old.lost.check": Fig("results/gaps/repeat.json", "check-internal/earlier/lost"),
    "p.voice.tune.in": Fig(VOICE, "tune-en/inside-the-piece/agree_gain", "f2"),
    "p.voice.tune.all": Fig(VOICE, "tune-en/whole-recording/agree_gain", "f2"),
    "p.voice.check.in": Fig(VOICE, "check-en/inside-the-piece/agree_gain", "f2"),
    "p.voice.check.all": Fig(VOICE, "check-en/whole-recording/agree_gain", "f2"),
    "p.voice.check.lost": Fig(VOICE, "check-en/whole-recording/lost"),
    # SCR-1754
    "c.n": bar("SCR-1754", "listed-terms-right-gain", "n"),
    "c.gain": bar("SCR-1754", "listed-terms-right-gain", fmt="f1"),
    "c.gain.low": low("SCR-1754", "listed-terms-right-gain", "f1"),
    "c.gain.high": high("SCR-1754", "listed-terms-right-gain", "f1"),
    "c.bar": bar("SCR-1754", "listed-terms-right-gain", "limit"),
    "c.invented.more": bar("SCR-1754", "invented-listed-terms-not-more"),
    "c.inv.none": Fig(VOC, f"{SCRIBE}/figures/all/all/invented/none/right_list"),
    "c.inv.list": Fig(VOC, f"{SCRIBE}/figures/all/all/invented/right/right_list"),
    "c.silent": bar("SCR-1754", "silent-clips-repeating-list"),
    "c.silent.n": bar("SCR-1754", "silent-clips-repeating-list", "n"),
    "c.w.gain": Fig(VOC, f"{WHISPER}/bars/[name=listed-terms-right-gain]/value", "f1"),
    "c.w.inv": Fig(VOC, f"{WHISPER}/bars/[name=invented-listed-terms-not-more]/value"),
    "c.recordings": Fig(VOC, f"{SCRIBE}/recordings/*", how="count"),
    "c.requests": Fig(VOC, "cost/paid_replies"),
    "c.usd": Fig(VOC, "cost/reported_usd", "usd"),
    "c.limit": Fig(VOC, "cost/limit_usd", "usd"),
    # SCR-1755
    "l.refused": Fig(SHARES, "loops/total/guard"),
    "l.total": bar("SCR-1755", "loops-refused", "n"),
    "l.today": Fig(SHARES, "loops/total/today"),
    "l.short": Fig(SHARES, "loops/made_short_repeats/guard"),
    "l.short.n": Fig(SHARES, "loops/made_short_repeats/n"),
    "l.run": Calc("-", bar("SCR-1755", "loops-refused", "n"), Fig(SHARES, "loops/made_short_repeats/n")),
    "l.made": Fig(SHARES, "loops/made/n"),
    "l.natural": Fig(SHARES, "loops/natural/n"),
    "l.natural.today": Fig(SHARES, "loops/natural/today"),
    "l.natural.more": Calc("-", Fig(SHARES, "loops/natural/guard"), Fig(SHARES, "loops/natural/today")),
    "l.neg.en": bar("SCR-1755", "lost-negation-refused-en", "n"),
    "l.neg.th": bar("SCR-1755", "lost-negation-refused-th", "n"),
    "l.good.en.bad": Fig(SHARES, "without_cut_off_lines/en/errors"),
    "l.good.en": Fig(SHARES, "without_cut_off_lines/en/judged"),
    "l.good.th.bad": Fig(SHARES, "without_cut_off_lines/th/errors"),
    "l.good.th": Fig(SHARES, "without_cut_off_lines/th/judged"),
    "l.all.en": Fig(NEG, "new/en:Light/all_gone"),
    "l.all.en.today": Fig(NEG, "new/en:Light/all_gone_refused_today"),
    "l.all.th": Fig(NEG, "new/th:Light/all_gone"),
    "l.all.th.today": Fig(NEG, "new/th:Light/all_gone_refused_today"),
    # SCR-1756
    "m.n": bar("SCR-1756", "made-up-lines-removed", "n"),
    "m.share": bar("SCR-1756", "made-up-lines-removed", fmt="f1"),
    "m.bar": bar("SCR-1756", "made-up-lines-removed", "limit"),
    "m.real": bar("SCR-1756", "real-lines-removed"),
    "m.real.n": bar("SCR-1756", "real-lines-removed", "n"),
    "m.limit": Fig(_verdict("SCR-1756"), "options/lines/options/repeatLimit"),
    "m.keep": Fig(_verdict("SCR-1756"), "options/lines/options/keep"),
    "m.nolabels": Fig(MADE, "frozen/without/without point 2/[name=made-up-lines-removed]/value", "f1"),
    "m.old.share": Fig("results/made-up-lines-before-change-9/figures.json", "bars/[name=made-up-lines-removed]/value", "f1"),
    "m.old.n": Fig("results/made-up-lines-before-change-9/figures.json", "bars/[name=made-up-lines-removed]/n"),
    "m.six.real": Fig(MADE, "second/bars/[name=real-lines-removed]/value"),
    "m.six.share": Fig(MADE, "second/bars/[name=made-up-lines-removed]/value", "f1"),
    "m.six.limit": Fig(MADE, "second/options/repeatLimit"),
    "m.th.better": Fig(MADE, "frozen/word_error_change/new-th:whisper-small/diff", "abs2"),
    "m.tune.removed": Fig(MADE_TUNE, "table/r8-k2/aimed_made_up_removed"),
    "m.tune.n": Fig(MADE_TUNE, "table/r6-k2/aimed_made_up_removed"),
    "m.places.repeat": Fig("results/made-up-lines/count.json", "places/repeat"),
    "m.places.polite": Fig("results/made-up-lines/count.json", "places/polite"),
    "m.places.ending": Fig("results/made-up-lines/count.json", "places/ending"),
    "m.th.n": bar("SCR-1756", "word-error-worse-new-th", "n"),
    "m.en.n": bar("SCR-1756", "word-error-worse-new-en", "n"),
    "m.clips": Fig(MADE, "quiet_clips/judged/app/clips"),
    # SCR-1757
    "t.same": bar("SCR-1757", "same-speakers-ts-cs"),
    "t.n": bar("SCR-1757", "same-speakers-ts-cs", "n"),
    "t.bad": bar("SCR-1757", "bad-rules-failing", "n"),
    "t.seconds": bar("SCR-1757", "runtime-seconds", fmt="f1"),
    "t.seconds.bar": bar("SCR-1757", "runtime-seconds", "limit"),
    # Today's app and the locked recordings (SCR-1788)
    "a.en": Fig(B, f"{BASE_EN}/error", "share0"),
    "a.th": Fig(B, f"{BASE_TH}/error", "share0"),
    "a.en.pct": Fig(B, f"{BASE_EN}/error", "share1"),
    "a.th.pct": Fig(B, f"{BASE_TH}/error", "share1"),
    "a.en.spk": Fig(B, f"{BASE_EN}/speaker/error", "share1"),
    "k.en.of100": locked_app("reserve-en:parakeet", "words", "int"),
    "k.th.of100": locked_app("reserve-th:thai", "words", "int"),
    "k.added": together_rows("added"),
    "k.unmatched": together_rows("unmatched"),
    "k.unmatched.share": Calc("%", together_rows("unmatched"), together_rows("added")),
    "a.new.en.n": bar("SCR-1753", "word-error-worse-new-en", "n"),
    "k.en": locked_app("reserve-en:parakeet", "words"),
    "k.en.spk": locked_app("reserve-en:parakeet", "speaker"),
    "k.th": locked_app("reserve-th:thai", "words"),
    "k.th.spk": locked_app("reserve-th:thai", "speaker"),
    "k.en.n": Fig(TOGETHER, "results/figures/app/reserve-en:parakeet/all/recordings"),
    "k.th.n": Fig(TOGETHER, "results/figures/app/reserve-th:thai/all/recordings"),
    "k.recovered": together_rows("recovered"),
    "k.lost": together_rows("lost"),
    "k.en.rule": Fig(TOGETHER, "results/rows/together-SCR-1753/reserve-en:parakeet/*/error", "share1", "wmean",
                     "results/rows/together-SCR-1753/reserve-en:parakeet/*/ref_tokens"),
    "k.en.gain": Fig(TOGETHER, "results/changes/SCR-1753/bars/[name=reserve-word-error-worse-en]/value", "abs2"),
}
FIGURES.update({
    "c.right.none": Fig(VOC, f"{SCRIBE}/recordings/*/none|right|judged|right", how="sum"),
    "c.right.list": Fig(VOC, f"{SCRIBE}/recordings/*/right|right|judged|right", how="sum"),
    "m.removed": Fig(MADE, "frozen/removed/*", how="sum"),
})


def locked_blocks(arm, field):
    """A count summed over the one-minute blocks of the locked English meetings."""
    return Fig(TOGETHER, f"results/rows/{arm}/reserve-en:parakeet/*/blocks/*/{field}", "int", "sum")


def locked_decoded(field):
    return Fig(TOGETHER, f"results/decoding/together-SCR-1753/reserve-en:parakeet/*/{field}", "int", "sum")


_matched = locked_blocks("app", "run_matched")
_tried_tune = Fig("empty/tune.json", "empty-2s-8s/*/speech_retried", how="sum")
FIGURES.update({
    "k.agree": Calc("%", Calc("-", locked_blocks("together-SCR-1753", "run_matched"), _matched),
                    locked_blocks("app", "ref_agree_tokens"), "f2"),
    "k.own": Calc("%", Calc("-", locked_blocks("app", "run_tokens"), _matched), locked_blocks("app", "run_tokens")),
    "k.extra": Calc("%", locked_decoded("extra_decoded_audio_s"), locked_decoded("app_decoded_audio_s"), "f1"),
    "e.own.back": Fig("empty/tune.json", "empty-2s-8s/[set=tune-internal]/back", how="sum"),
    "e.own.speech": Fig("empty/tune.json", "empty-2s-8s/[set=tune-internal]/speech", how="sum"),
    "e.pub.back": Fig("empty/tune.json", "empty-2s-8s/[set=tune-en]/back", how="sum"),
    "e.pub.speech": Fig("empty/tune.json", "empty-2s-8s/[set=tune-en]/speech", how="sum"),
    "e.tune.tried": _tried_tune,
    "e.try.share": Calc("%", Fig(EMPTY, f"{EMPTY_NEW}/speech_retried", how="sum"),
                        Fig(EMPTY, f"{EMPTY_NEW}/speech", how="sum")),
    "eng.still": Calc("-", Fig(ENGINE, "sets/new-en/pieces/empty_speech"),
                      Fig(ENGINE, "sets/new-en/pieces/back_speech")),
    "p.own": Fig(GAPS_TUNE, f"{FROZEN_GAPS}/tune-internal/agree_gain", "f2"),
    "p.pub": Fig(GAPS_TUNE, f"{FROZEN_GAPS}/tune-en/agree_gain", "f2"),
    "p.own.filled": Fig(GAPS_TUNE, f"{FROZEN_GAPS}/tune-internal/filled"),
    "p.pub.filled": Fig(GAPS_TUNE, f"{FROZEN_GAPS}/tune-en/filled"),
    "p.old.back.tune": Fig("results/gaps/repeat.json", "tune-internal/earlier/recovered"),
    "p.old.back.check": Fig("results/gaps/repeat.json", "check-internal/earlier/recovered"),
    "p.old.lost": Calc("+", Fig("results/gaps/repeat.json", "tune-internal/earlier/lost"),
                       Fig("results/gaps/repeat.json", "check-internal/earlier/lost")),
    # the terms on the 13 lists themselves; c.said and c.n count the times they were said
    "c.terms": Fig(str(Path(__file__).resolve().parent / "vocab/lists.json"), "*/right/*", how="count"),
    "c.said": Fig(VOC, f"{SCRIBE}/figures/all/all/said"),
    "c.more": Calc("-", Fig(VOC, f"{SCRIBE}/recordings/*/right|right|judged|right", how="sum"),
                   Fig(VOC, f"{SCRIBE}/recordings/*/none|right|judged|right", how="sum")),
    "l.script": Calc("+", Fig(SHARES, "loops/made/n"), Fig(SHARES, "loops/made_short_repeats/n")),
    "l.internal": Fig(SHARES, "loops/real_internal/n"),
    "l.nots.en": Fig(JUDGE, "other_variants/number/new:en:Light/newly_refused"),
    "l.nots.th": Fig(JUDGE, "other_variants/number/new:th:Light/newly_refused"),
})

# A figure that no JSON file holds as a value: (file, list in it or None for a text file's lines, pattern, format).
NOTE_FIGURES = {
    "v.floor": (_verdict("SCR-1751"), "notes", r"cannot get below ([\d.]+)% speaker error", None),
    "t.build": (_verdict("SCR-1757"), "notes", r"The C# build \((\d+) s on", None),
    # locked recordings: the count of filled gaps is in no JSON file, only in the second route's printout
    "k.filled": ("together-second-route.txt", None, r"^reserve-en \{'filled': (\d+),", None),
    "t.find": (_verdict("SCR-1757"), "notes", r"about ([\d.]+) hours for", None),
}

# Digits that are names or quoted wording, not measured figures.
FIXED_WORDS = [
    r"SCR-\d+", r"\bD\d+\b", r"\bQ\d\b", r"\d+ December( 2026)?", r"C#", r"sherpa-onnx 1\.13\.5", r"Scribe v3", r"large v3",
    r"(results|video-facts)-\d{4}-\d{2}-\d{2}\.md", r"Contract change 7", r"\"15\" and \"17\"", r"S\d{3}_T\d{3}", r"(ES|TS|IS|EN)\d{4}[a-d]?", r"IB\d{4}", r"Contract change 9", r"segmentation 3\.0", r"GigaSpeech2", r"June 2024", r"September 2025", r"95% interval",
    r"\b(5|10) minute windows?", r"\bof 100\b", r"IB400[34]", r"less than 1 s", r"under 1 s", r"1 s of voice", r"1\. ", r"[2-9]\. ",
    # quoted from the old Feature descriptions, to say they were wrong
    r"said 15 and 17", r"9 of 12",
]


def loader(root: Path):
    cache = {}

    def load(file: str):
        if file not in cache:
            path = root / file
            if not path.exists():
                if file.startswith("verdicts/"):
                    raise MissingVerdict(f"no verdict file for {Path(file).stem}: {path}")
                raise FileNotFoundError(path)
            text = path.read_text(encoding="utf-8")
            cache[file] = json.loads(text) if file.endswith(".json") else text.splitlines()
        return cache[file]

    return load


def verdict_of(load, change: str) -> str:
    """The final verdict. verdict.final ran only on a copy, inside together.json; where it did not run, the
    change's own verdict is final."""
    own = load(_verdict(change))["verdict"]
    after = load(TOGETHER)["results"]["changes"].get(change)
    return after["verdict_after"] if after else own


def figure(load, name: str) -> str:
    if name.startswith("verdict:"):
        return WORDS[verdict_of(load, name.split(":")[1])]
    if name.startswith("worse:"):
        change = name.split(":")[1]
        entries = load(_verdict(change))["worse"]
        if not entries:
            return "No recording got worse."
        return "\n".join(f"- {w['meeting']}: {w['points']:.2f}" for w in entries)
    if name in NOTE_FIGURES:
        file, key, pattern, fmt = NOTE_FIGURES[name]
        lines = load(file) if key is None else load(file)[key]
        found = [m.group(1) for line in lines if (m := re.search(pattern, line))]
        if len(found) != 1:
            raise Wrong(f"{name}: {len(found)} notes in {file} match")
        return FORMATS[fmt](float(found[0])) if fmt else found[0]
    spec = FIGURES[name]
    return FORMATS[spec.fmt](spec.value(load))


HOLE = re.compile(r"\{\{([^}]+)\}\}")


def render(template: str, root: Path) -> str:
    load = loader(root)
    for change in CHANGES:  # a missing verdict stops the report, whether or not the template names it
        load(_verdict(change))
    return HOLE.sub(lambda m: figure(load, m.group(1)), template)


def check(document: str, template: str, root: Path) -> list[tuple[str, str]]:
    """Read every figure out of the document and compare it with the JSON. Returns (name, figure) pairs."""
    load = loader(root)
    parts = HOLE.split(template)
    pattern = "".join(re.escape(p) if i % 2 == 0 else "(.*?)" for i, p in enumerate(parts))
    match = re.fullmatch(pattern, document, re.S)
    if match is None:
        raise Wrong("the document's words are not the template's")
    seen = []
    for name, shown in zip(parts[1::2], match.groups(), strict=True):
        if shown != figure(load, name):
            raise Wrong(f"{name}: the document says {shown!r}, the JSON gives {figure(load, name)!r}")
        seen.append((name, shown))
    return seen


def unsourced_digits(template: str) -> list[str]:
    """Digits typed into a template that FIXED_WORDS does not explain."""
    text = HOLE.sub(" ", template)
    for allowed in FIXED_WORDS:
        text = re.sub(allowed, " ", text)
    return [line.strip() for line in text.splitlines() if re.search(r"\d", line)]


def templates() -> dict[str, str]:
    folder = Path(__file__).parent / "report_templates"
    return {p.stem: p.read_text(encoding="utf-8") for p in sorted(folder.glob("*.md"))}


def main() -> None:
    args = argparse.ArgumentParser()
    args.add_argument("--run", type=Path, default=run_dir())
    args.add_argument("--out", type=Path)
    given = args.parse_args()
    out = given.out or given.run / "results/report"
    out.mkdir(parents=True, exist_ok=True)
    for name, template in templates().items():
        text = render(template, given.run)
        check(text, template, given.run)
        (out / f"{name}.md").write_text(text, encoding="utf-8")
        print(out / f"{name}.md", len(text))


if __name__ == "__main__":
    main()
