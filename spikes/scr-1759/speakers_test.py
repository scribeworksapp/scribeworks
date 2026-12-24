"""SCR-1775: does the similar-voices rule (SCR-1751) hold on recordings that had no part in choosing it?

    python speakers_test.py repeat   the first test's 16 recordings again, app and rule
    python speakers_test.py proof    new-en, new-th, H1602, H1701 (after the freeze), 10 and 5 minute windows, words on new
    python speakers_test.py people   People count 2 to 5 on every recording
    python speakers_test.py report   reads the saved runs, writes the verdict and <run>/results/SCR-1751/tables.md

Every run goes through runner.run, so a saved run is reused and every run on `new` is in the proof log. The grid and the
counts near the edge (part of `report`) join saved speaker windows with the arm's own module in Node.
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.optimize import linear_sum_assignment

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import runner  # noqa: E402  (first: it puts spikes/scr-1355 on the path)
import finder  # noqa: E402
import problems  # noqa: E402
import score  # noqa: E402
import scoring  # noqa: E402
import sets  # noqa: E402
import verdict  # noqa: E402

ARM, CHANGE = "similar-voices", "SCR-1751"
MODEL = {"en": "parakeet", "th": "thai"}
WINDOWS = (10, 5)
COUNTS = (2, 3, 4, 5)
FROZEN = {"apartSeconds": 45, "apartThreshold": 0.7}
GRID_SECONDS, GRID_LIKENESS = (30, 45, 60, 75), (0.65, 0.7, 0.75)
# The columns of the first test's table (SCR-1751).
COLUMNS = {
    "Thai tuning": sets.SETS["tune-th"],
    "Thai check": sets.SETS["check-th"],
    "English tuning": sets.SETS["tune-en"],
    "English check": ["EN2002b", "IS1009b"],
    "English, new speakers": ["IS1008a", "TS3004a"],
    "Internal A, B, C": sets.SETS["tune-internal"],
}
# Speaker error in %, (app, rule), as the first test reported them on 24 December.
EXPECTED = {"Thai tuning": (36.9, 23.9), "Thai check": (28.1, 21.8), "English tuning": (18.6, 18.6), "English check": (17.4, 17.4),
            "English, new speakers": (18.3, 18.3), "Internal A, B, C": (22.8, 22.8)}
FIRST_TEST = [i for ids in COLUMNS.values() for i in ids]


def recordings(names) -> list[dict]:
    rows = {r["id"]: r for name in ("tune", "check") for r in sets.recordings(name)}
    if any(n not in rows for n in names):
        rows.update({r["id"]: r for r in sets.recordings("new")})
    return [rows[n] for n in names]


def get(meeting, arm, window=10, people=None, speakers_only=True) -> dict:
    return runner.run(meeting, MODEL[meeting["language"]], arm, window, people, speakers_only, log=lambda *a: None)


def has_windows_5(meeting) -> bool:
    return meeting["id"] not in sets.SETS["tune-internal"]  # the first test had no 5 minute windows for A, B, C


# ---------------------------------------------------------------- figures from turns

def people_in(turns) -> int:
    return len({t[2] for t in turns})


def spk(meeting, turns) -> dict:
    seconds, blocks = scoring.speaker_figures(meeting, turns)
    return {"meeting": meeting["id"], "group": meeting["group"], "seconds": seconds, "blocks": blocks}


def one_person(meeting, turns) -> dict:
    """Speaker error counted only where the reference has exactly one person speaking (and outside the collar). The same
    sums as scoring.speaker_figures, with the frames narrowed; the best one-to-one match is taken on these frames."""
    names, ref, use = scoring._speaker_reference(meeting)
    use = use & (ref.sum(0) == 1)
    found = sorted({w for _, _, w in turns})
    hyp = scoring._counts([(s / 1000, e / 1000, w) for s, e, w in turns], found, ref.shape[1])[:, use]
    ref = ref[:, use]
    both = ref.astype(np.int32) @ (hyp > 0).astype(np.int32).T if found else np.zeros((len(names), 0))
    right = np.zeros(ref.shape[1], int)
    for r, h in zip(*linear_sum_assignment(-both)) if found else ():
        right += np.minimum(ref[r], hyp[h])
    nr, nh = ref.sum(0), hyp.sum(0)
    missed, false_alarm, confusion = np.maximum(0, nr - nh), np.maximum(0, nh - nr), np.minimum(nr, nh) - right
    at = np.flatnonzero(use) // (scoring.BLOCK_S * scoring.HOP)
    n = int(at.max()) + 1 if len(at) else 0
    per = lambda v: np.bincount(at, weights=v, minlength=n) / scoring.HOP
    total, wrong = per(nr), per(missed + false_alarm + confusion)
    seconds = {"total": float(nr.sum()) / scoring.HOP, "missed": float(missed.sum()) / scoring.HOP,
               "false_alarm": float(false_alarm.sum()) / scoring.HOP, "confusion": float(confusion.sum()) / scoring.HOP}
    return {"meeting": meeting["id"], "group": meeting["group"], "seconds": seconds,
            "blocks": {str(k): {"spk_total": float(total[k]), "spk_error": float(wrong[k])} for k in range(n)}}


def error(figures) -> float:
    """Pooled speaker error in % of the speaker time."""
    total = sum(f["seconds"]["total"] for f in figures)
    return 100 * sum(f["seconds"][k] for f in figures for k in ("missed", "false_alarm", "confusion")) / total


def floor(meetings) -> float:
    """The speaker error no answer with one voice at a time can get under: the second and third voices are always missed."""
    total = missed = 0
    for m in meetings:
        _, ref, use = scoring._speaker_reference(m)
        n = ref[:, use].sum(0)
        total += n.sum()
        missed += np.maximum(0, n - 1).sum()
    return 100 * missed / total


def change(base, mine) -> dict:
    """Rule minus app in points with the 95% interval (scoring.compare on the speaker blocks)."""
    return scoring.compare(base, mine, "speaker")


def kind(meeting) -> str:
    """The Thai sessions apart: two people, three women, three men, or mixed (the letter of the corpus speaker code)."""
    if meeting["speakers"] == 2:
        return "two people"
    letters = {p[0] for p in sets.PEOPLE[meeting["id"]].split()}
    return {("F",): "three women", ("M",): "three men"}.get(tuple(sorted(letters)), "mixed")


def people_bars(cases) -> tuple[dict, dict]:
    """`cases`: (set, count asked, meeting, app turns, rule turns). Returns the two People count bars. The first counts
    recordings that show more people than asked for with any count. The second is the worst of every set and count of the
    pooled speaker error of the rule minus the app's with the same count."""
    ids = {m["id"] for _, _, m, _, _ in cases}
    over = {m["id"] for _, n, m, _, mine in cases if people_in(mine) > n}
    worst = None
    for set_name, n in sorted({(s, n) for s, n, *_ in cases}):
        some = [c for c in cases if c[0] == set_name and c[1] == n]
        got = change([spk(m, a) for _, _, m, a, _ in some], [spk(m, b) for _, _, m, _, b in some])
        if worst is None or got["diff"] > worst["diff"]:
            worst = {**got, "set": set_name, "count": n}
    return ({"name": "people-count-never-more", "value": len(over), "n": len(ids), "interval": None},
            {"name": "people-count-speaker-error-worse", "value": worst["diff"], "n": len(ids),
             "interval": [worst["low"], worst["high"]], "set": worst["set"], "count": worst["count"]})


# ---------------------------------------------------------------- joining saved windows with chosen values

def saved_windows(meeting, window) -> list[dict]:
    with runner._finder_cache(runner.run_dir()):
        path = finder.windows_path(meeting, window)
    saved = json.loads(path.read_text())
    if not saved["complete"]:
        raise ValueError(f"{meeting['id']}: the {window} minute windows are not complete")
    return saved["windows"]


def joined(meetings, window, options) -> list[list]:
    """The turns of each meeting from the arm's module with these options."""
    host = runner.Host()
    try:
        entry = {"path": str(HERE / "rules" / "similar-voices.ts"), "options": options}
        host.call("load", join=entry, piece=[], lines=None)
        return [[(t["startMs"], t["endMs"], t["speaker"]) for t in host.call("join", windows=saved_windows(m, window), numClusters=None)["turns"]]
                for m in meetings]
    finally:
        host.close()


def edge(windows) -> dict:
    """How close the voices of one recording sit to the two values. Voices: window speakers with a voice print. A pair:
    two voices of one window, both with 35 s or more, whose likeness is within 0.03 of 0.7."""
    out = {"voices": 0, "seconds_near": 0, "pairs": 0, "pairs_near": 0, "voices_near": 0}
    for w in windows:
        voices = [s for s in w["speakers"] if s["centroid"]]
        near = set()
        out["voices"] += len(voices)
        for i, s in enumerate(voices):
            if abs(s["speechMs"] / 1000 - FROZEN["apartSeconds"]) <= 10:
                out["seconds_near"] += 1
                near.add(i)
        for i in range(len(voices)):
            for j in range(i + 1, len(voices)):
                if min(voices[i]["speechMs"], voices[j]["speechMs"]) < (FROZEN["apartSeconds"] - 10) * 1000:
                    continue
                a, b = np.asarray(voices[i]["centroid"]), np.asarray(voices[j]["centroid"])
                out["pairs"] += 1
                if abs(float(a @ b / (np.linalg.norm(a) * np.linalg.norm(b))) - FROZEN["apartThreshold"]) <= 0.03:
                    out["pairs_near"] += 1
                    near.update((i, j))
        out["voices_near"] += len(near)
    return out


# ---------------------------------------------------------------- stages

def repeat() -> int:
    """Step 1. Exits 1 when a figure is not the first test's (to one decimal)."""
    bad = 0
    for window in WINDOWS:
        for name, ids in COLUMNS.items():
            meetings = [m for m in recordings(ids) if window == 10 or has_windows_5(m)]
            if not meetings:
                continue
            got = {arm: [spk(m, get(m, arm, window)["turns"]) for m in meetings] for arm in ("app", ARM)}
            a, b = error(got["app"]), error(got[ARM])
            line = f"{window:>2} min  {name:24s} app {a:5.1f}  rule {b:5.1f}"
            if window == 10:
                want = EXPECTED[name]
                same = (round(a, 1), round(b, 1)) == want
                bad += not same
                line += f"   first test {want[0]} {want[1]}  {'same' if same else 'DIFFERENT'}"
            print(line, flush=True)
    return 1 if bad else 0


def proof() -> int:
    heldout = recordings(sets.SETS["check-internal"])
    for window in WINDOWS:
        for m in [*sets.recordings("new"), *heldout]:
            for arm in ("app", ARM):
                words = window == 10 and m["set"].startswith("new-")
                run = get(m, arm, window, speakers_only=not words)
                print(f"{window} min {arm} {m['id']}: {run['people']} people, {len(run['lines'])} lines", flush=True)
    print("all done")
    return 0


def everyone() -> list[dict]:
    return [*sets.recordings("tune"), *sets.recordings("check"), *sets.recordings("new")]


def people() -> int:
    for m in everyone():
        for n in COUNTS:
            for arm in ("app", ARM):
                get(m, arm, 10, people=n)
        print(f"{m['id']}: done", flush=True)
    print("all done")
    return 0


# ---------------------------------------------------------------- where the Thai words are lost

SILENT_S, SILENT_CHARS = 3.0, 20


def char_errors(meeting, run):
    """Per character of the Thai reference, as the scorer counts them: (its middle time, errors on it, 1 if missing)."""
    refs = score.reference_tokens(json.loads(Path(meeting["reference"]).read_text()), "th")
    pairs = score.align([r[0] for r in refs], [h[0] for h in score.TOKENS["th"]([line["text"] for line in run["lines"]])])
    wrong, missing = np.ones(len(refs), int), np.ones(len(refs), int)
    for what, i, _ in pairs:
        if i is not None:
            wrong[i], missing[i] = what != "equal", what == "delete"
    return np.array([(r[1] + r[2]) / 2 for r in refs]), wrong + score.added_to(pairs, len(refs)), missing


def silences(times, pieces) -> list[tuple]:
    """(piece length in s, mask of the reference characters) for every stretch of SILENT_S or more inside a piece where the
    model gives no token although the reference has SILENT_CHARS characters or more. The model gives token starts only."""
    out = []
    for p in pieces:
        edge = p["start"]
        for at in [*(p["start"] + t for t in p["times"]), p["end"]]:
            mask = (times >= edge) & (times < at)
            if at - edge >= SILENT_S and mask.sum() >= SILENT_CHARS:
                out.append((p["end"] - p["start"], mask))
            edge = max(edge, at)
    return out


def silence_figures(meetings, app_runs, rule_runs) -> dict:
    """Both arms compared over the same characters: those in a silence of either arm."""
    total = {"chars": 0, "extra": 0, "extra_in_silences": 0, "app_stretches": 0, "rule_stretches": 0,
             "app_missing": 0, "app_missing_in_silences": 0, "meetings": {}, "lengths": []}
    for m, a, b in zip(meetings, app_runs, rule_runs):
        times, err_a, missing_a = char_errors(m, a)
        _, err_b, _ = char_errors(m, b)
        quiet_a, quiet_b = silences(times, a["pieces"]), silences(times, b["pieces"])
        none = np.zeros(len(times), bool)
        in_a = np.logical_or.reduce([none, *(mask for _, mask in quiet_a)])
        either = np.logical_or.reduce([in_a, *(mask for _, mask in quiet_b)])
        extra = int(err_b.sum() - err_a.sum())
        total["chars"] += len(times)
        total["extra"] += extra
        total["extra_in_silences"] += int(err_b[either].sum() - err_a[either].sum())
        total["app_stretches"] += len(quiet_a)
        total["rule_stretches"] += len(quiet_b)
        total["app_missing"] += int(missing_a.sum())
        total["app_missing_in_silences"] += int(missing_a[in_a].sum())
        total["lengths"] += [length for length, _ in quiet_a + quiet_b]
        total["meetings"][m["id"]] = {"chars": len(times), "extra": extra, "app": len(quiet_a), "rule": len(quiet_b)}
    return total


def by_recording(base, mine, draws=20000) -> list[float]:
    """95% interval in points of mine minus base, drawing whole recordings. `base` and `mine`: (denominator, errors) per recording."""
    a, b = np.array(base, float), np.array(mine, float)
    pick = np.random.default_rng(scoring.SEED).integers(0, len(a), (draws, len(a)))
    rate = lambda v: 100 * v[pick, 1].sum(1) / v[pick, 0].sum(1)
    return [float(x) for x in np.percentile(rate(b) - rate(a), [2.5, 97.5])]


# ---------------------------------------------------------------- report

def table(head, rows) -> str:
    return "\n".join(["| " + " | ".join(head) + " |", "|" + "---|" * len(head), *("| " + " | ".join(map(str, r)) + " |" for r in rows)])


def points(c) -> str:
    return f"{c['diff']:+.1f} [{c['low']:+.1f}, {c['high']:+.1f}]"


def report() -> int:
    log = []
    new = sets.recordings("new")
    every = everyone()
    by_set = {name: [m for m in every if m["set"] == name] for name in sets.SETS if not name.startswith("reserve")}
    ten = {(m["id"], arm): get(m, arm, 10, speakers_only=not m["set"].startswith("new-")) for m in every for arm in ("app", ARM)}
    five = {(m["id"], arm): get(m, arm, 5) for m in [*new, *by_set["check-internal"]] for arm in ("app", ARM)}
    runs = {10: ten, 5: five}

    def figs(meetings, arm, window, how=spk):
        return [how(m, runs[window][m["id"], arm]["turns"]) for m in meetings]

    # words (10 minute windows, the new sets)
    rows_by, base_by = {}, {}
    for key in ("new-en:parakeet", "new-th:thai"):
        name = key.split(":")[0]
        base_by[key] = [scoring.score(m, ten[m["id"], "app"]) for m in by_set[name]]
        rows_by[key] = [scoring.score(m, ten[m["id"], ARM], ten[m["id"], "app"]) for m in by_set[name]]

    # the two People count bars
    cases = [(m["set"], n, m, get(m, "app", 10, people=n)["turns"], get(m, ARM, 10, people=n)["turns"]) for m in every for n in COUNTS]
    never, worse_count = people_bars([c for c in cases if c[0].startswith("new-")])

    th = by_set["new-th"]
    five_change = change(figs(th, "app", 5), figs(th, ARM, 5))
    few5 = sum(people_in(five[m["id"], "app"]["turns"]) < m["speakers"] for m in th)
    bars = [{"name": "th-speaker-error-down-10min"},
            {"name": "th-speaker-error-down-5min", "value": -five_change["diff"], "n": few5,
             "interval": [-five_change["high"], -five_change["low"]]},
            never, {k: worse_count[k] for k in ("name", "value", "n", "interval")}]

    history = runner.freeze.history(CHANGE)
    on_new = [r for r in history if r["set"].startswith("new-")]
    hashes = {r["arm_hash"] for r in on_new}
    if hashes != {runner.freeze.arm_hash(ARM)}:
        raise SystemExit("the runs on new do not all have the hash of the committed arm")
    frozen = frozen_commit()
    notes = [
        f"The People count speaker error bar is the worst of each new set with each count: here {worse_count['set']} with People {worse_count['count']}.",
        "Speaker figures with a People count come from the runner, which cuts and decodes again where the app only relabels. The speaker figures are the same.",
        "The server's C# version of the rule is not built or tested.",
        f"new-th: an answer with one voice at a time cannot get below {floor(th):.1f}% speaker error, because the reference often marks several people at once.",
    ]
    not_tested = ["the server's C# version of the rule", "several languages switched on", "vocabulary words",
                  "transcribing while recording (off by default)", "a phone's processor", "Whisper: the rule moves the cuts, so its words can change"]
    path = verdict.write(CHANGE, ARM, rows_by, bars, not_tested, notes, frozen_commit=frozen, base_rows_by_set=base_by,
                         affects=["new-en", "new-th"])
    saved = verdict.load(path)

    log.append(f"Verdict: **{saved['verdict']}**\n")
    log.append(table(["Bar", "Limit", "Value", "95% interval", "n (needs)", "Result"], [
        [b["name"], f"{b['limit']} {b['unit']}", "-" if b["value"] is None else round(b["value"], 2),
         "-" if b["interval"] is None else f"{b['interval'][0]:.2f} to {b['interval'][1]:.2f}", f"{b['n']} ({b['min_n']})", b["status"]]
        for b in saved["bars"]]))

    log.append("\n## Speaker error by set (%, lower is better)\n\nChange is rule minus app in points, with the 95% interval. 'One person' counts only time where the reference has exactly one speaker; it is not judged.\n")
    out = []
    for window in WINDOWS:
        for name, meetings in by_set.items():
            if window == 5 and name not in ("new-en", "new-th", "check-internal"):
                continue
            a, b = figs(meetings, "app", window), figs(meetings, ARM, window)
            a1, b1 = figs(meetings, "app", window, one_person), figs(meetings, ARM, window, one_person)
            out.append([name, window, len(meetings), f"{error(a):.1f}", f"{error(b):.1f}", points(change(a, b)),
                        f"{error(a1):.1f}", f"{error(b1):.1f}", points(change(a1, b1)), f"{floor(meetings):.1f}"])
    log.append(table(["Set", "Window min", "Recordings", "App", "Rule", "Change", "One person: app", "rule", "change", "Floor"], out))
    log.append("\nThe floor is what no answer with one voice at a time can get under.")

    log.append("\n## Every recording (10 and 5 minute windows)\n\nPeople: real, then found by the app and by the rule.\n")
    out = []
    for m in every:
        for window in WINDOWS:
            if (m["id"], "app") not in runs[window]:
                continue
            a, b = figs([m], "app", window), figs([m], ARM, window)
            a1, b1 = figs([m], "app", window, one_person), figs([m], ARM, window, one_person)
            out.append([m["id"].replace("Hijack_", ""), m["set"], window, m["speakers"], people_in(runs[window][m["id"], "app"]["turns"]),
                        people_in(runs[window][m["id"], ARM]["turns"]), f"{error(a):.1f}", f"{error(b):.1f}", f"{error(a1):.1f}", f"{error(b1):.1f}", points(change(a1, b1))])
    log.append(table(["Recording", "Set", "Win", "Real", "App", "Rule", "Error app", "rule", "One person app", "rule", "One person change"], out))

    log.append("\n## new-th per group of people and per kind of session (10 minute windows)\n")
    out = []
    groups = [(g, [m for m in th if m["group"] == g]) for g in dict.fromkeys(m["group"] for m in th)]
    kinds = [(k, [m for m in th if kind(m) == k]) for k in ("three women", "three men", "mixed", "two people")]
    all_thai = [m for m in every if m["language"] == "th"]
    for label, meetings in [*((f"new-th, group {g}", ms) for g, ms in groups), *((f"new-th, {k}", ms) for k, ms in kinds),
                            *((f"all Thai (tune, check, new), {k}", [m for m in all_thai if kind(m) == k])
                              for k in ("three women", "three men", "mixed", "two people"))]:
        if not meetings:
            out.append([label, 0, "-", "-", "-", "-"])
            continue
        a, b = figs(meetings, "app", 10), figs(meetings, ARM, 10)
        right = lambda arm: sum(people_in(ten[m["id"], arm]["turns"]) == m["speakers"] for m in meetings)
        out.append([label, len(meetings), f"{error(a):.1f}", f"{error(b):.1f}", points(change(a, b)),
                    f"{right('app')} and {right(ARM)}"])
    log.append(table(["Sessions", "n", "App", "Rule", "Change", "Right number of people: app and rule"], out))

    log.append("\n## Too many and too few people\n")
    out = []
    for window in WINDOWS:
        for label, meetings in [("new-en", by_set["new-en"]), ("new-th", th), ("H1602, H1701", by_set["check-internal"]),
                                ("tune and check", [m for m in every if not m["set"].startswith("new-")])]:
            if any((m["id"], "app") not in runs[window] for m in meetings):
                continue
            row = [label, window, len(meetings)]
            for arm in ("app", ARM):
                found = [(people_in(runs[window][m["id"], arm]["turns"]), m["speakers"]) for m in meetings]
                row += [sum(f > r for f, r in found), sum(f < r for f, r in found), sum(f == r for f, r in found)]
            out.append(row)
    log.append(table(["Recordings", "Win", "n", "App too many", "too few", "right", "Rule too many", "too few", "right"], out))
    out = []
    for name in sets.SETS:
        if name.startswith("reserve"):
            continue
        got = [problems.problem("similar_voices", m, ten[m["id"], "app"], ten[m["id"], ARM]) for m in by_set[name]]
        out.append([name, *(sum(g[k] for g in got) for k in ("cases", "fixed", "harmed"))])
    log.append("\nCounting the problem (10 minute windows). A case is a recording where the app finds too few people; fixed means the rule finds the right number; harmed means a recording that was right now has too many.\n")
    log.append(table(["Set", "Cases", "Fixed", "Harmed"], out))

    log.append("\n## Words (10 minute windows, pooled word error %, Thai in characters)\n")
    out = []
    for key in rows_by:
        a, b = scoring.pooled(base_by[key]), scoring.pooled(rows_by[key])
        out.append([key, f"{100 * a['error']:.2f}", f"{100 * b['error']:.2f}", points(scoring.compare(base_by[key], rows_by[key]))])
        for x, y in zip(base_by[key], rows_by[key]):
            out.append([x["meeting"].replace("Hijack_", ""), f"{100 * x['error']:.2f}", f"{100 * y['error']:.2f}", f"{100 * (y['error'] - x['error']):+.2f}"])
    log.append(table(["Recordings", "App", "Rule", "Change"], out))
    out = []
    for key in rows_by:
        a, b = scoring.pooled(base_by[key]), scoring.pooled(rows_by[key])
        out.append([key, f"{100 * a['wrong_speaker']:.2f}", f"{100 * b['wrong_speaker']:.2f}",
                    points(scoring.compare(base_by[key], rows_by[key], "wrong_speaker"))])
    log.append("\nWords given to the wrong person (% of matched words, not judged):\n")
    log.append(table(["Recordings", "App", "Rule", "Change"], out))

    log.append("\nHow new-th was cut and what went missing (all 10 sessions together). Missing, wrong and added are % of reference characters.\n")
    out = []
    for label, arm in (("app", "app"), ("rule", ARM)):
        mine = [ten[m["id"], arm] for m in th]
        pieces = [p for r in mine for p in r["pieces"]]
        rows = base_by["new-th:thai"] if arm == "app" else rows_by["new-th:thai"]
        whole = scoring.pooled(rows)
        out.append([label, len(pieces), f"{sum(p['end'] - p['start'] for p in pieces) / len(pieces):.1f}",
                    sum(p["end"] - p["start"] < 3 for p in pieces), sum(not p["text"] for p in pieces),
                    *(f"{100 * whole[k]:.2f}" for k in ("missing", "wrong", "added"))])
    log.append(table(["Arm", "Pieces", "Mean s", "Under 3 s", "Empty", "Missing", "Wrong", "Added"], out))

    got = silence_figures(th, [ten[m["id"], "app"] for m in th], [ten[m["id"], ARM] for m in th])
    log.append(f"\n## Where the extra Thai errors sit\n\nA silence is {SILENT_S:g} s or more inside a piece with no token while the reference has "
               f"{SILENT_CHARS} characters or more there. Both arms are compared over the characters in a silence of either.\n")
    most = max(got["meetings"], key=lambda k: got["meetings"][k]["extra"])
    one = got["meetings"][most]
    log.append(table(["Measure", "Value"], [
        ["Extra errors, characters", got["extra"]],
        ["Of those, in silences", f"{got['extra_in_silences']} ({100 * got['extra_in_silences'] / got['extra']:.0f}%, "
                                  f"{100 * got['extra_in_silences'] / got['chars']:.2f} of {100 * got['extra'] / got['chars']:.2f} points)"],
        ["Silent stretches: app, rule", f"{got['app_stretches']}, {got['rule_stretches']}"],
        [f"Silent stretches in {most.replace('Hijack_', '')}: app, rule", f"{one['app']}, {one['rule']}"],
        ["Pieces with a silence, length in s", f"{min(got['lengths']):.1f} to {max(got['lengths']):.1f}"],
        ["App's missing characters that are in its silences", f"{got['app_missing_in_silences']} of {got['app_missing']}"],
        [f"Share of the extra errors in {most.replace('Hijack_', '')}", f"{100 * one['extra'] / got['extra']:.0f}%"],
        ["Rise without it, points", f"{100 * (got['extra'] - one['extra']) / (got['chars'] - one['chars']):.2f}"]]))

    log.append("\n## Intervals drawn by recording\n\nRule minus app in points, 95%, drawing whole recordings instead of 60 s blocks.\n")
    sums = lambda meetings, arm: [(f["seconds"]["total"], sum(f["seconds"][k] for k in ("missed", "false_alarm", "confusion")))
                                  for f in figs(meetings, arm, 10)]
    chars = lambda arm: [(len(e), e.sum()) for e in (char_errors(m, ten[m["id"], arm])[1] for m in th)]
    ranges = [("new-th speaker error", by_recording(sums(th, "app"), sums(th, ARM))),
              ("new-th word error", by_recording(chars("app"), chars(ARM))),
              ("new-en speaker error", by_recording(sums(by_set["new-en"], "app"), sums(by_set["new-en"], ARM)))]
    log.append(table(["Figure", "Low", "High"], [[name, f"{low:+.1f}", f"{high:+.1f}"] for name, (low, high) in ranges]))

    log.append("\n## People count set by hand (10 minute windows)\n")
    out = []
    for name in sets.SETS:
        for n in COUNTS:
            some = [c for c in cases if c[0] == name and c[1] == n]
            if not some:
                continue
            a = [spk(m, x) for _, _, m, x, _ in some]
            b = [spk(m, y) for _, _, m, _, y in some]
            out.append([name, n, len(some), f"{error(a):.1f}", f"{error(b):.1f}", points(change(a, b)),
                        sum(people_in(x) > n for _, _, _, x, _ in some), sum(people_in(y) > n for _, _, _, _, y in some),
                        sum(x != y for _, _, _, x, y in some)])
    log.append(table(["Set", "People", "Recordings", "App", "Rule", "Change", "More than asked: app", "rule", "Recordings that differ"], out))

    worse = []
    for window in WINDOWS:
        for m in every:
            if (m["id"], "app") in runs[window]:
                a, b = error(figs([m], "app", window)), error(figs([m], ARM, window))
                if b - a > 1e-9:
                    worse.append([m["id"], f"{window} min windows", f"{b - a:+.2f}"])
    for name, n, m, x, y in cases:
        d = error([spk(m, y)]) - error([spk(m, x)])
        if d > 1e-9:
            worse.append([m["id"], f"People {n}", f"{d:+.2f}"])
    for w in saved["worse"]:
        if w["what"] == "word error":
            worse.append([w["meeting"], "word error", f"{w['points']:+.2f}"])
    log.append("\n## Every recording that got worse (points)\n")
    log.append(table(["Recording", "Where", "Points"], worse) if worse else "None.")

    log.append("\n## How sensitive the values are (tune and check only; speaker error %)\n")
    columns = {**COLUMNS, "H1602, H1701": sets.SETS["check-internal"]}
    for window in WINDOWS:
        use = {k: [m for m in recordings(ids) if window == 10 or (has_windows_5(m) and m["id"] not in sets.SETS["check-internal"])]
               for k, ids in columns.items()}
        use = {k: v for k, v in use.items() if v}
        meetings = [m for v in use.values() for m in v]
        choices = [("today", {"apartThreshold": 0.5})] + [(f"{s} s, {t}", {"apartSeconds": s, "apartThreshold": t})
                                                       for s in GRID_SECONDS for t in GRID_LIKENESS]
        out = []
        for label, options in choices:
            turns = dict(zip((m["id"] for m in meetings), joined(meetings, window, options)))
            out.append([label, *(f"{error([spk(m, turns[m['id']]) for m in v]):.1f}" for v in use.values()),
                        sum(people_in(turns[m["id"]]) == m["speakers"] for m in meetings),
                        sum(people_in(turns[m["id"]]) > m["speakers"] for m in meetings)])
        log.append(f"\n{window} minute windows:\n")
        log.append(table(["Values", *use, f"Right number (of {len(meetings)})", "Too many"], out))

    log.append("\n## How close to the edge the new recordings are\n\nVoices with 35 to 55 s of speech, and pairs of voices from one window (both 35 s or more) whose likeness is 0.67 to 0.73. This describes the risk and changes nothing.\n")
    out = []
    for window in WINDOWS:
        for name in ("new-en", "new-th"):
            total = {}
            for m in by_set[name]:
                for k, v in edge(saved_windows(m, window)).items():
                    total[k] = total.get(k, 0) + v
            out.append([name, window, total["voices"], total["seconds_near"], total["pairs"], total["pairs_near"], total["voices_near"]])
    log.append(table(["Set", "Win", "Voices", "Near 45 s", "Pairs", "Near 0.7", "Voices near either"], out))

    first = min(r["at"] for r in on_new)
    others = [r for r in history if r["arm_hash"] not in hashes]
    log.append(f"\n## The freeze\n\nArm commit `{frozen}`. All {len(on_new)} logged runs on `new` have one arm hash, `{next(iter(hashes))[:12]}`; the first was at "
               f"{first[:19]}Z. The log also holds {len(others)} runs with another hash, on {', '.join(sorted({r['set'] for r in others})) or 'no set'}. "
               f"Code commit of the verdict `{saved['code_commit']}`.")

    out_dir = runner.run_dir() / "results" / CHANGE
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "tables.md").write_text("\n".join(log) + "\n")
    print(out_dir / "tables.md", path, saved["verdict"])
    return 0


def frozen_commit() -> str:
    """The last commit that touched the arm or its module: that is the freeze."""
    import subprocess
    files = [str(HERE / "arms" / f"{ARM}.json"), str(HERE / "rules" / "similar-voices.ts")]
    return subprocess.run(["git", "-C", str(HERE), "log", "-1", "--format=%H", "--", *files],
                          capture_output=True, text=True, check=True).stdout.strip()


def main(argv) -> int:
    stages = {"repeat": repeat, "proof": proof, "people": people, "report": report}
    if len(argv) != 1 or argv[0] not in stages:
        print(__doc__)
        return 2
    return stages[argv[0]]()


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
