"""Port checks against the app's TypeScript, and the scorer's own checks."""
import json, random, re, subprocess, tempfile
from pathlib import Path

import numpy as np

import cutter, speakers
from common import APP, REPO, load_audio, testset

HERE = Path(__file__).parent


def ts(what, module, source):
    done = subprocess.run(
        ["node", "--disable-warning=ExperimentalWarning", HERE / "ts_driver.mjs", what, module, source],
        capture_output=True, text=True, check=True)
    return json.loads(done.stdout)


# The app's own cutter before SCR-1513 D12 replaced it on the phone: the last shared-branch commit that still has it.
# `cutter.cut(..., rolling=False)` is its twin, and this keeps checking that port bit for bit.
APP_CUTTER_REF = "33759a20"


def app_cutter_source() -> str:
    return subprocess.run(["git", "-C", str(APP), "show", f"{APP_CUTTER_REF}:src/ScribeWorks.Mobile/src/speech/phraseSegmenter.ts"],
                          capture_output=True, text=True, check=True).stdout


def patched_segmenter(tmp: Path, cap_s, pause_ms) -> Path:
    source = app_cutter_source()
    for name, value in (("MAX_PHRASE_SAMPLES", f"{cap_s} * TARGET_RATE"), ("TRAILING_SILENCE_FRAMES", str(pause_ms // 20))):
        source, n = re.subn(rf"(export const {name} = )[^;]+;", rf"\g<1>{value};", source)
        assert n == 1, name
    path = tmp / f"phraseSegmenter-{cap_s}-{pause_ms}.ts"
    path.write_text(source)
    return path


def close(ours, theirs, tolerance_ms=20) -> bool:
    """Same phrases, every cut within `tolerance_ms`, and each one's samples exactly the length of its span."""
    return len(ours) == len(theirs) and all(
        abs(a[0] - b[0]) <= tolerance_ms and abs(a[1] - b[1]) <= tolerance_ms and b[2] == (b[1] - b[0]) * 16
        for a, b in zip(ours, theirs))


def check_cutter(meetings, seconds=None):
    """Two ports. The `app` cutter, as it was before SCR-1513 D12, against the old TypeScript: exact. The phone's cutter now
    (the `floor` cutter with merge, SCR-1513 D12 and D13) against `cutter.cut(rolling=True)` and `merge`: within 20 ms."""
    ok = True
    with tempfile.TemporaryDirectory() as d:
        tmp = Path(d)
        old = tmp / "phraseSegmenter-app.ts"
        old.write_text(app_cutter_source())
        cases = [(15, 300, old)]
        cases += [(c, p, patched_segmenter(tmp, c, p)) for c, p in ((28, 300), (15, 600), (28, 600), (60, 1000))]
        signals = {}
        for m in meetings:
            x = load_audio(m["audio"])[: seconds * 16000 if seconds else None]
            gain = cutter.cutting_gain(x)
            signals[m["id"]] = cutter.apply_gain(x, gain)
        # Speech, then 20 s of steady noise, then speech: makes the recovery path fire whatever the meetings hold.
        some = next(iter(signals.values()))[: 60 * 16000]
        noise = np.random.default_rng(1).normal(0, 0.05, 20 * 16000).astype(np.float32)
        signals["made: speech + steady noise"] = np.concatenate([some, noise, some])
        raws = {m["id"]: load_audio(m["audio"])[: seconds * 16000 if seconds else None] for m in meetings}
        raws["made: speech + steady noise"] = np.concatenate([raws[next(iter(raws))][: 60 * 16000], noise, raws[next(iter(raws))][: 60 * 16000]])
        for name, x in signals.items():
            raw = tmp / "x.f32"
            x.tofile(raw)
            for cap_s, pause_ms, module in cases:
                theirs = ts("cutter", module, raw)
                phrases, floor = cutter.cut(x, cap_s, pause_ms)
                ours = [[p.start_ms, p.end_ms, (p.end - p.start) * 320] for p in phrases]
                same = ours == theirs["phrases"] and floor == theirs["floor"]
                ok &= same
                why = {w: sum(p.why == w for p in phrases) for w in ("pause", "cap", "recovery", "flush")}
                print(f"{'same' if same else 'DIFFERENT'}  {name}  cap {cap_s} s, pause {pause_ms} ms: "
                      f"{len(ours)} phrases {why}, floor {floor:.6f}")
        # The phone now: raw audio, the floor cutter, then merge (K6: cutter floor, merge_gap_ms 1000).
        # 50 s of speech-like level with no pause, so the cap (and a merge around it) is cut: only the phone's check needs it.
        rng = np.random.default_rng(2)
        t = np.arange(50 * 16000) / 16000
        loud = (rng.normal(0, 0.1, len(t)) * (0.3 + 0.7 * np.abs(np.sin(np.pi * 2.5 * t)))).astype(np.float32)
        raws["made: 50 s without a pause"] = np.concatenate([rng.normal(0, 0.002, 2 * 16000).astype(np.float32), loud, rng.normal(0, 0.002, 3 * 16000).astype(np.float32)])
        for name, x in raws.items():
            raw = tmp / "x.f32"
            x.tofile(raw)
            theirs = ts("cutter", APP / "speech/phraseSegmenter.ts", raw)
            found = cutter.merge(cutter.cut(x, 15, 300, rolling=True)[0], 15, 1000)
            ours = [[p.start_ms, p.end_ms, (p.end - p.start) * 320] for p in found]
            floor = cutter.cut(x, 15, 300, rolling=True)[1]
            same = close(ours, theirs["phrases"]) and abs(floor - theirs["floor"]) <= 1e-9
            ok &= same
            worst = max((max(abs(a[0] - b[0]), abs(a[1] - b[1])) for a, b in zip(ours, theirs["phrases"])), default=0)
            why = {w: sum(p.why == w for p in cutter.cut(x, 15, 300, rolling=True)[0]) for w in ("pause", "cap", "flush")}
            print(f"{'within 20 ms' if same else 'DIFFERENT'}  phone: {name}, floor cutter + merge 1000: {len(ours)} phrases {why} "
                  f"(the phone's {len(theirs['phrases'])}), worst cut off by {worst} ms, floor {floor:.6f} vs {theirs['floor']:.6f}")
    return ok


def check_online(meetings, seconds=200):
    """Cutters must look back only: cutting the start of a recording gives the same phrases as cutting all of it. And what
    `merge` and the cap promise holds."""
    ok = True
    for m in meetings:
        x = load_audio(m["audio"])[: 2 * seconds * 16000]
        for how in ("app", "silero", "floor"):
            s = {"cap_s": 15, "pause_ms": 300, "cut_level": 0.06, "cutter": how, "cut_gain": "none"}
            whole, part = cutter.phrases_for(x, s)[0], cutter.phrases_for(x[: seconds * 16000], s)[0]
            # The last 16 s of the part may still be open in it.
            early = lambda found: [p for p in found if p.end * 0.02 < seconds - 16]
            same = early(whole) == early(part)
            merged = cutter.merge(whole, 15, 1000)
            fits = all(p.end - p.start <= 750 for p in whole + merged) and all(a.end <= b.start for a, b in zip(whole, whole[1:]))
            kept = all(any(a.start <= p.start and p.end <= a.end for a in merged) for p in whole)
            ok &= same and fits and kept
            print(f"{'ok' if same and fits and kept else 'WRONG'}  online: {m['id']} {how}: {len(early(whole))} phrases, "
                  f"same from the start alone {same}, in order and under the cap {fits}, {len(whole)} merge to {len(merged)} with none lost {kept}")
    return ok


def check_turns(n=5000):
    rng = random.Random(7)
    cases = []
    for _ in range(n):
        at, turns = rng.randrange(0, 3000), []
        for _ in range(rng.randrange(0, 12)):
            end = at + rng.choice([200, 500, 900, 1000, 1500, 4000]) + rng.randrange(0, 3) * 7
            turns.append((at, end, rng.randrange(1, 4)))
            at = max(0, end + rng.choice([-800, -300, 0, 0, 101, 400, 2500]))
        start = rng.randrange(0, 400) * 20
        cases.append((start, start + rng.randrange(3, 1400) * 20, turns))
    with tempfile.TemporaryDirectory() as d:
        path = Path(d) / "cases.json"
        path.write_text(json.dumps([
            {"phrase": {"startMs": s, "endMs": e}, "turns": [{"startMs": a, "endMs": b, "speaker": w} for a, b, w in t]}
            for s, e, t in cases]))
        theirs = ts("turns", APP / "core/speakers/turnCut.ts", path)
    bad = cut_up = 0
    for (s, e, t), want in zip(cases, theirs):
        pieces = [[a, b, speakers.speaker_of(a, b, t)] for a, b in speakers.cut_at_turns(s, e, t)]
        cut_up += len(pieces) > 1
        bad += pieces != want["pieces"] or speakers.speaker_of(s, e, t) != want["speaker"]
    print(f"{'same' if not bad else 'DIFFERENT'}  turn cut: {n} random cases, {cut_up} cut into pieces, {bad} differ")
    return not bad


def _options(o):
    return dict(threshold=o["threshold"], count=o["numClusters"], min_share=o["minShare"], min_seconds=o["minSeconds"])


def _same_join(ours, want):
    return (ours["count"] == want["count"] and ours["speakerOf"] == want["speakerOf"]
            and [list(t) for t in ours["turns"]] == [[t["startMs"], t["endMs"], t["speaker"]] for t in want["turns"]])


def check_join(n=300, saved=()):
    golden = json.loads((REPO / "src/contracts/speakers/join-golden.json").read_text())["cases"]
    bad = [c["name"] for c in golden if not _same_join(speakers.join_windows(c["windows"], **_options(c["options"])), c["expected"])]
    print(f"{'same' if not bad else 'DIFFERENT'}  join: {len(golden)} golden cases {bad or ''}")
    rng = np.random.default_rng(3)
    cases = []
    for _ in range(n):
        people = rng.normal(size=(rng.integers(1, 6), 16))
        windows = []
        for w in range(rng.integers(1, 7)):
            turns, at, who = [], w * 60000, {}
            while at < (w + 1) * 60000 - 4000:
                local = int(rng.integers(0, 7))
                end = at + int(rng.integers(200, 9000))
                turns.append({"startMs": at, "endMs": end, "local": local})
                who[local] = who.get(local, 0) + end - at
                at = end + int(rng.integers(-300, 900))
            made = [{"local": k, "speechMs": ms, "centroid": None if rng.random() < 0.15 else
                     speakers._unit(people[k % len(people)] + rng.normal(size=16) * rng.uniform(0.2, 1.4)).tolist()} for k, ms in who.items()]
            windows.append({"index": w, "startMs": w * 60000, "endMs": (w + 1) * 60000, "turns": turns, "speakers": made})
        cases.append({"windows": windows, "options": {"threshold": float(rng.choice([0.3, 0.5, 0.7])),
                      "numClusters": None if rng.random() < 0.7 else int(rng.integers(1, 5)), "minShare": 0.02, "minSeconds": 10}})
    real = {"threshold": 0.5, "numClusters": None, "minShare": 0.02, "minSeconds": 10}
    cases += [{"windows": json.loads(Path(p).read_text())["windows"], "options": real} for p in saved]
    with tempfile.TemporaryDirectory() as d:
        path = Path(d) / "cases.json"
        path.write_text(json.dumps(cases))
        theirs = ts("join", APP / "core/speakers/speakerJoin.ts", path)
    worse = sum(not _same_join(speakers.join_windows(c["windows"], **_options(c["options"])), t) for c, t in zip(cases, theirs))
    print(f"{'same' if not worse else 'DIFFERENT'}  join: {n} random and {len(cases) - n} real window sets, {worse} differ")
    return not bad and not worse


def check_score():
    """The scorer on made-up cases whose answers are known by hand."""
    import score, stats
    ok = True
    def expect(name, got, want):
        nonlocal ok
        good = got == want or (isinstance(want, float) and abs(got - want) < 1e-9)
        ok &= good
        print(f"{'ok' if good else 'WRONG'}  score: {name}: {got}" + ("" if good else f", wanted {want}"))

    text = "well we are going to look at twenty five remote controls and uh don't worry L_C_D_ is cheap okay now bye".split()
    ref = [{"start": i * 0.5, "end": i * 0.5 + 0.4, "text": w, "speaker": "A" if i < 12 else "B"} for i, w in enumerate(text)]
    def lines(words, at=12, names=(1, 2)):
        return [{"start": 0, "end": at / 2, "text": " ".join(words[:at]), "speaker": names[0]},
                {"start": at / 2, "end": len(words) / 2, "text": " ".join(words[at:]), "speaker": names[1]}]
    whole = [(0, len(text) / 2)]
    cuts = {"cap": [], "turn": [6.0], "pause_end": [whole[0][1]]}
    r = score.score(ref, "en", lines(text), whole, cuts)
    expect("perfect text, errors", r["error"], 0.0)
    expect("perfect text, wrong speaker", r["wrong_speaker"], 0.0)
    expect("perfect text, cp", r["cp_error"], 0.0)
    expect("perfect text, outside phrases", r["outside_phrases"], 0.0)
    n = r["tokens"]
    r = score.score(ref, "en", lines(text, names=(2, 1)), whole, cuts)
    expect("found speakers numbered the other way, wrong speaker", r["wrong_speaker"], 0.0)
    r = score.score(ref, "en", lines(text, names=(1, 1)), whole, cuts)
    expect("everyone one speaker, wrong speaker tokens", round(r["wrong_speaker"] * n), sum(len(x) for x in (["do", "not"], ["worry"], ["lcd"], ["is"], ["cheap"], ["okay"], ["now"], ["bye"])))
    changed = list(text); changed[5] = "cook"; del changed[0]; changed.insert(10, "extra")
    r = score.score(ref, "en", lines(changed), whole, cuts)
    expect("one wrong, one missing, one added", [round(r[k] * n) for k in ("wrong", "missing", "added")], [1, 1, 1])
    expect("blocks add up to the total", sum(b[1] for b in r["blocks"].values()) / n, r["error"])
    r = score.score(ref, "en", [], whole, cuts)
    expect("no text at all, missing", r["missing"], 1.0)

    thai = [{"start": 0, "end": 4, "text": "อาหาร หลัก หลัก สิบ สอง อย่าง สำหรับ", "speaker": "F1"}, {"start": 4, "end": 6, "text": "ครับ ผม M ศูนย์ สี่", "speaker": "M1"}]
    got = [{"start": 0, "end": 4, "text": "อาหารหลักๆ 12 อย่าง ส\u0e4d\u0e32หรับ", "speaker": 1}, {"start": 4, "end": 6, "text": "ครับผม! m ๐๔", "speaker": 2}]
    r = score.score(thai, "th", got, [(0, 6)], {"cap": [], "turn": [4.0], "pause_end": [6.0]})
    expect("Thai with a repeat mark, digits, split sara am and punctuation", r["error"], 0.0)
    expect("Thai wrong speaker", r["wrong_speaker"], 0.0)

    base = {"m": {"score": {"blocks": {str(k): [100, 20 + k % 5, 80, 8] for k in range(60)}}}}
    other = {"m": {"score": {"blocks": {str(k): [100, 25 + k % 5, 80, 8] for k in range(60)}}}}
    b = stats.compare(base, other)
    expect("bootstrap, every block 5 points worse", [round(b["words"][k], 6) for k in ("diff", "low", "high")], [5.0, 5.0, 5.0])
    expect("bootstrap, no difference", [b["wrong_speaker"][k] for k in ("diff", "low", "high")], [0.0, 0.0, 0.0])
    return ok


def check_level():
    """Raising a phrase: to the level, never down, never past the limit, and silence stays silence."""
    tone, ok = np.sin(np.arange(16000) * 0.3).astype(np.float32), True
    for size, limit, want in ((1.0, 20, 1), (0.05, 20, None), (0.01, 20, None), (1e-4, 20, 20), (1e-4, None, None), (0.0, 20, 1)):
        gain = cutter.phrase_gain(tone * np.float32(size), 0.06, limit)
        level = float(np.percentile(cutter.frame_levels(tone * np.float32(size * gain)), 95))
        good = gain == want if want else abs(level - 0.06) < 1e-4
        ok &= good
        print(f"{'ok' if good else 'WRONG'}  level: tone of {size:g}, limit {limit}: gain {gain:g}, level after {level:.4f}")
    return ok


def check_retry(meetings, seconds=200):
    """The second decode with a made-up model: one token a second, but nothing after 4 s of a piece longer than 10 s. And
    voice is measured looking back only."""
    import again

    def once(a, b, silence):
        n = (b - a) / 16000
        times = [float(t) for t in range(int(n)) if n <= 10.1 or t < 4 or silence]
        return {"text": "x" * len(times), "tokens": ["x"] * len(times), "times": times, "durations": [], "seconds": 1.0}

    ok = True
    for m in meetings:
        x = load_audio(m["audio"])[: 2 * seconds * 16000]
        voice, part = again.Voice(x), again.Voice(x[: seconds * 16000])
        back = np.array_equal(voice.total[: len(part.total)], part.total)
        a, b = 1000, 1000 + 15 * 16000
        for how in ("halves", "thirds", "pad6"):
            at = [a, *again.quiet_cuts(x, a, b, how), b] if how != "pad6" else [a, b]
            d = again.decode(once, x, a, b, f"{how}@0.01", voice)
            whole = all(p < q for p, q in zip(at, at[1:])) and d["times"] == sorted(d["times"]) and d["times"][-1] <= 15
            same = again.decode(once, x, a, b, f"{how}@99", voice) == once(a, b, None)
            good = back and whole and same and d["again"]["kept"] and len(d["tokens"]) > 10
            ok &= good
            print(f"{'ok' if good else 'WRONG'}  retry: {m['id']} {how}: voice looks back only {back}, pieces in order {whole}, "
                  f"left alone above the line {same}, tokens {d['again']['first_tokens']} > {len(d['tokens'])}")
    return ok


def run(what, meetings):
    import models
    from common import CACHE
    en = [m for m in meetings.values() if m["set"] != "long"]
    work = {"models": models.verify, "turns": check_turns, "score": check_score,
            "join": lambda: check_join(saved=sorted((CACHE / "speakers").glob("*-w*.json"))), "cutter": lambda: check_cutter(en)}
    tune = {m["set"]: m for m in meetings.values() if m["set"] in ("en-tune", "th-tune")}
    work["online"] = lambda: check_online(tune.values())
    work["level"] = check_level
    work["retry"] = lambda: check_retry(tune.values())
    results = [work[w]() for w in what]
    return all(results)


def check_level_twin():
    """PhraseLevelTwinMatchesTheSineAndSilenceFixtures: K4's two fixtures, and its edges."""
    from phraselevel import phrase_level_db
    sine = (0.1 * np.sin(2 * np.pi * 1000 * np.arange(16000) / 16000)).astype(np.float32)
    got = {"sine 0.1 at 1 kHz": phrase_level_db(sine), "silence": phrase_level_db(np.zeros(16000, np.float32)),
           "319 samples": phrase_level_db(sine[:319]), "320 samples": phrase_level_db(sine[:320])}
    # Nearest rank, index ceil(0.95 * n) - 1: 19 frames reach the loud last one (index 18); 20 frames stop at 18, still quiet.
    frames = lambda n: np.concatenate([np.full(320 * (n - 1), 0.001, np.float32), np.full(320, 0.5, np.float32)])
    at19, at20 = phrase_level_db(frames(19)), phrase_level_db(frames(20))
    good = (abs(got["sine 0.1 at 1 kHz"] - -23.0) <= 0.1 and got["silence"] == -120 and got["319 samples"] is None
            and got["320 samples"] is not None and abs(at20 - -60.0) < 0.1 and abs(at19 - 20 * np.log10(0.5)) < 0.1)
    print(f"{'ok' if good else 'WRONG'}  level twin (PhraseLevelTwinMatchesTheSineAndSilenceFixtures): {got}, 19 frames {at19:.1f}, 20 frames {at20:.1f}")
    return good


def check_after_verb():
    """AfterVerbRoundTripsWithTheDouble: seconds to milliseconds, language and speaker, both ways, through the `after` verb."""
    import paired
    lines = [{"start": 1.2345, "end": 2.5, "text": "so the,", "speaker": 2, "levelDb": -30.0},
             {"start": 2.6, "end": 4.0, "text": "plan is", "speaker": 2, "levelDb": -31.5},
             {"start": 4.1, "end": 5.0, "text": "# noise", "speaker": 1, "levelDb": -50.0},
             {"start": 5.1, "end": 6.0, "text": "last one", "speaker": None, "levelDb": None},
             {"start": 7.0, "end": 8.0, "text": "kept", "speaker": 3, "levelDb": -20.0}]
    sent = paired.to_after(lines, "en")["lines"]
    got = paired.after(lines, "en", HERE / "after_double.ts")
    want = [{"start": 1.235, "end": 4.0, "text": "so the, plan is", "speaker": 2, "language": "en"},
            {"start": 5.1, "end": 6.0, "text": "last one", "speaker": None, "language": "en"},
            {"start": 7.0, "end": 8.0, "text": "kept", "speaker": 3, "language": "en"}]
    ms = sent[0]["segment"]["startMs"] == 1235 and sent[1]["segment"]["endMs"] == 4000 and sent[0]["levelDb"] == -30.0
    # No speaker and no language: the keys are absent on the way in, and absent on the way out.
    bare = paired.after([{"start": 0, "end": 1, "text": "hi", "speaker": None}], None, HERE / "after_double.ts")
    good = got == want and ms and bare == [{"start": 0.0, "end": 1.0, "text": "hi", "speaker": None}] and "speaker" not in paired.to_after([{"start": 0, "end": 1, "text": "x", "speaker": None}], None)["lines"][0]["segment"]
    print(f"{'ok' if good else 'WRONG'}  after verb (AfterVerbRoundTripsWithTheDouble): {len(got)} segments out of {len(lines)}" + ("" if good else f"\n got {got}"))
    return good


def check_whisper_retry():
    """A piece of 3 s of tone with an empty first decode is thin, and 3 s of silence isn't; plain speech with enough words isn't."""
    import again
    rng = np.random.default_rng(1)
    tone = (0.1 * np.sin(2 * np.pi * 440 * np.arange(48000) / 16000)).astype(np.float32) + rng.standard_normal(48000).astype(np.float32) * 1e-4
    quiet_start = np.concatenate([np.full(8000, 1e-4, np.float32), tone[8000:]])
    silence = np.zeros(48000, np.float32)
    cases = {"3 s of tone, empty decode": (again.is_thin(quiet_start, ""), True), "3 s of silence": (again.is_thin(silence, ""), False),
             "3 s of tone, 2 words": (again.is_thin(quiet_start, "one two"), True),
             "3 s of tone, 3 words a second": (again.is_thin(quiet_start, " ".join(["w"] * 9)), False),
             "thank you is silence": (again.is_silence_or_label("Thank you."), True), "label": (again.is_silence_or_label("[BLANK_AUDIO]"), True),
             "speech": (again.is_silence_or_label("Thank you for the plan."), False)}
    ok = True
    for name, (got, want) in cases.items():
        ok &= got == want
        print(f"{'ok' if got == want else 'WRONG'}  whisper retry: {name}: {got}")
    return ok


def run_paired(meetings):
    """What works without SCR-1355's deleted data."""
    import models
    a = [m for m in meetings.values() if m["id"] == "A"]
    results = [models.verify(only=("whisper-small", "speakers")), check_level_twin(), check_whisper_retry(), check_after_verb(), check_score(),
               check_cutter(a, seconds=300)]
    return all(results)
