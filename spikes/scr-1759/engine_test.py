"""SCR-1780: does a newer speech engine fill the phrases Parakeet leaves empty, and what else does it change?

    python -B engine_test.py route    # the old engine through the worker route against the saved `app` run of one tune recording
    python -B engine_test.py tune     # tune-internal and tune-en, both engines
    python -B engine_test.py new      # new-en, once, after the arm is committed
    python -B engine_test.py clips    # the quiet clips, once, after the arm is committed

"Before" is the saved run of the arm `app` (made here only for a quiet clip that has none). "After" is the arm
`engine-1.13.5`: the same app code, cuts and speaker windows, with Parakeet decoding in `<run>/.venv1135`. Speaker finding
stays on the app's engine. Figures are saved in `<run>/results/SCR-1780/<stage>.json` and hold counts and ids, never words.
"""
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent / "scr-1355"))

import common  # noqa: E402
import engine as worker_engine  # noqa: E402  (spikes/scr-1355, imported and never edited)
import engine_pool  # noqa: E402
import freeze  # noqa: E402
import listen  # noqa: E402
import paired  # noqa: E402
import runner  # noqa: E402
import scoring  # noqa: E402
import sets  # noqa: E402

TODAY, NEWER = engine_pool.TODAY, "1.13.5"
ARM, BASE_ARM, MODEL = "engine-1.13.5", "app", "parakeet"
ROUTE_MEETING = "ES2004a"
TUNE = ("tune-internal", "tune-en")
SLACK_S = 0.5
RUN_FIELDS = ("pieces", "raw_lines", "dropped", "lines", "turns", "people", "decoded_samples")


def results_dir() -> Path:
    return runner.run_dir() / "results" / "SCR-1780"


def today_venv() -> Path:
    return common.RUN / worker_engine.VENVS[TODAY]


def newer_venv() -> Path:
    return runner.run_dir() / engine_pool.OTHER_VENVS[NEWER]


# ---------------------------------------------------------------- the two engines

def reported_version(venv: Path) -> str:
    """What a process of this venv says its sherpa-onnx is."""
    out = subprocess.run([str(venv / "bin" / "python"), "-B", "-c", "import sherpa_onnx; print(sherpa_onnx.__version__)"],
                         capture_output=True, text=True, timeout=120)
    if out.returncode != 0:
        raise RuntimeError(f"{venv}: no version: {out.stderr.strip()[-500:]}")
    return out.stdout.strip()


def versions(venvs: dict | None = None) -> dict:
    """{wanted version: what its process reports}. A mix-up raises."""
    venvs = venvs or {TODAY: today_venv(), NEWER: newer_venv()}
    got = {want: reported_version(venv) for want, venv in venvs.items()}
    if wrong := {want: has for want, has in got.items() if want != has}:
        raise RuntimeError(f"wrong engine version (wanted: found): {wrong}")
    return got


class Worker(worker_engine.Worker):
    """`engine.Worker` in the given venv. The worker refuses to start on another version than `version`; what it wrote on
    stderr goes into the error when its process ends."""

    def __init__(self, venv: Path, version: str, model: str, language: str):
        python = Path(venv) / "bin" / "python"
        if not python.is_file():
            raise engine_pool.EngineMissing(f"engine {version} needs its venv at {venv}")
        self.version, self.errors = version, tempfile.TemporaryFile()
        self.process = engine_pool.spawn_child([python, "-B", worker_engine.__file__, version, model, language, "int8"],
                                               stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=self.errors)

    def decode(self, x) -> dict:
        try:
            return super().decode(x)
        except (RuntimeError, BrokenPipeError) as error:
            code = self.process.wait()
            self.errors.seek(0)
            said = self.errors.read().decode(errors="replace").strip()[-500:]
            raise RuntimeError(f"engine {self.version}: its process ended with {code}: {said}") from error

    def close(self):
        super().close()
        self.process.stdout.close()
        self.errors.close()


class WorkerEngine(engine_pool.RealEngine):
    """RealEngine's decode (so the same result fields) with the recogniser in a worker."""

    def __init__(self, venv: Path, version: str, model: str, language: str):
        self.model, self.recognizer = model, None
        self.worker = Worker(venv, version, model, language)


def factory(venv: Path):
    return lambda engine, model, language: WorkerEngine(venv, engine, model, language)


class Recording(engine_pool.EnginePool):
    """An EnginePool that notes, for every piece it is asked to decode, the hash of the samples and whether the app's
    engine has decoded exactly these samples before (its decode is in the shared cache)."""

    def __init__(self, run_dir, factory):
        super().__init__(run_dir, factory=factory)
        self.seen: list[tuple[str, bool]] = []

    def decode(self, engine, model, language, samples) -> dict:
        key, _ = self.cache.key(TODAY, model, language, samples)
        sha = hashlib.sha256(np.ascontiguousarray(samples, np.float32).tobytes()).hexdigest()
        self.seen.append((sha, self.cache.get(key) is not None))
        return super().decode(engine, model, language, samples)


def newer_pool() -> Recording:
    return Recording(runner.run_dir(), factory(newer_venv()))


def note_samples(kind: str, rec_id: str, seen: list) -> None:
    """One file for each recording or clip that was decoded; a saved run decodes nothing and keeps its file."""
    if seen:
        common.write_json(results_dir() / "samples" / kind / f"{rec_id}.json",
                          {"id": rec_id, "pieces": len(seen), "seen_by_app": sum(old for _, old in seen), "sha256": [sha for sha, _ in seen]})


def samples_of(kind: str, rec_id: str) -> dict:
    path = results_dir() / "samples" / kind / f"{rec_id}.json"
    if not path.is_file():
        raise RuntimeError(f"{rec_id}: no record of the samples the {NEWER} engine got")
    return json.loads(path.read_text())


# ---------------------------------------------------------------- runs

def saved_app_run(meeting: dict) -> dict:
    """The saved `app` run, only if it was made from today's files. It is never made again here."""
    path = runner.run_path(runner.run_dir(), BASE_ARM, "w10", MODEL, meeting["id"])
    parts = runner.inputs(meeting["audio"], MODEL, TODAY, True, meeting["language"])
    saved = runner._stored(path, freeze.arm_hash(BASE_ARM), runner.inputs_hash(parts), False)
    if saved is None:
        raise RuntimeError(f"{meeting['id']}: no saved app run made from these files")
    return saved


def newer_run(meeting: dict, pool: Recording) -> dict:
    pool.seen = []
    out = runner.run(meeting, MODEL, ARM, pool=pool)
    note_samples("recordings", meeting["id"], pool.seen)
    return out


def differences(a: dict, b: dict) -> dict:
    """{field: how many entries differ} between two runs, for the fields a Run's output is made of."""
    out = {}
    for field in RUN_FIELDS:
        x, y = a[field], b[field]
        if isinstance(x, list):
            out[field] = abs(len(x) - len(y)) + sum(p != q for p, q in zip(x, y))
        else:
            out[field] = int(x != y)
    return out


def route() -> dict:
    """The app's engine through the same worker route as the newer one, with an empty decode cache, against the saved run."""
    meeting = runner.recording(ROUTE_MEETING)
    saved = saved_app_run(meeting)
    real = runner.run_dir()
    scratch = results_dir() / "route"
    shutil.rmtree(scratch, ignore_errors=True)
    (real / "locks").mkdir(parents=True, exist_ok=True)
    scratch.mkdir(parents=True)
    (scratch / "locks").symlink_to(real / "locks")  # the same two places in the queue for decoding
    for folder in (real / "cache").glob("models-*"):
        shutil.copytree(folder, scratch / "cache" / folder.name)
    before = os.environ.get("SCR1759_RUN")
    os.environ["SCR1759_RUN"] = str(scratch)
    pool = engine_pool.EnginePool(scratch, factory=factory(today_venv()))
    try:
        got = runner.run(meeting, MODEL, BASE_ARM, pool=pool)
        misses = pool.misses
    finally:
        pool.close()
        os.environ.pop("SCR1759_RUN") if before is None else os.environ.__setitem__("SCR1759_RUN", before)
    out = {"meeting": meeting["id"], "engine": TODAY, "pieces": len(saved["pieces"]), "decoded_by_the_worker": misses,
           "lines": len(saved["lines"]), "differ": differences(saved, got)}
    common.write_json(results_dir() / "route.json", out)
    if any(out["differ"].values()) or misses < len(saved["pieces"]):
        raise RuntimeError(f"the worker route does not give the saved app run: {out}")
    return out


# ---------------------------------------------------------------- figures

# is_empty, has_speech and the matching in empty_pieces are copied from problems/empty_phrases.py on wip/SCR-1778 (K9),
# so the two tests count an empty phrase and a matching word the same way.
def is_empty(text: str) -> bool:
    return sum(c.isalpha() for c in text) < 2


def has_speech(reference, start: float, end: float) -> bool:
    for r in reference:
        inside = min(r["end"], end) - max(r["start"], start)
        if inside > 0 and inside >= min(1.0, (r["end"] - r["start"]) / 2):
            return True
    return False


def _near_words(reference, start, end) -> list[str]:
    return [w for r in reference if r["end"] > start - SLACK_S and r["start"] < end + SLACK_S for w in paired.tokens(r["text"])]


def piece_figures(reference: list, base: list, new: list) -> dict:
    """The two runs' pieces side by side. They are cut the same way, which is checked."""
    if [(p["start"], p["end"]) for p in base] != [(p["start"], p["end"]) for p in new]:
        raise RuntimeError("the two runs do not have the same pieces")
    out = dict.fromkeys(("pieces", "empty", "empty_no_text", "empty_speech", "back_speech", "back_no_speech", "back_words", "back_matched",
                         "back_speech_words", "back_speech_matched", "newly_empty", "newly_empty_words", "newly_empty_matched",
                         "filled", "filled_other_string", "filled_other_words", "base_words", "new_words", "base_words_gone",
                         "new_words_added"), 0)
    for a, b in zip(base, new):
        start, end = a["start"], a["end"]
        x, y = paired.tokens(a["text"]), paired.tokens(b["text"])
        out["pieces"] += 1
        if is_empty(a["text"]):
            speech = has_speech(reference, start, end)
            out["empty"] += 1
            out["empty_no_text"] += a["text"] == ""
            out["empty_speech"] += speech
            if not is_empty(b["text"]):
                matched = sum(paired.matched(y, _near_words(reference, start, end))[0])
                out["back_speech" if speech else "back_no_speech"] += 1
                out["back_words"] += len(y)
                out["back_matched"] += matched
                if speech:
                    out["back_speech_words"] += len(y)
                    out["back_speech_matched"] += matched
            continue
        if is_empty(b["text"]):
            out["newly_empty"] += 1
            out["newly_empty_words"] += len(x)
            out["newly_empty_matched"] += sum(paired.matched(x, _near_words(reference, start, end))[0])
        out["filled"] += 1
        out["filled_other_string"] += a["text"] != b["text"]
        out["filled_other_words"] += x != y
        in_x, in_y = paired.matched(x, y)
        out["base_words"] += len(x)
        out["new_words"] += len(y)
        out["base_words_gone"] += len(x) - sum(in_x)
        out["new_words_added"] += len(y) - sum(in_y)
    return out


def recording_figures(meeting: dict, base: dict, new: dict) -> dict:
    reference = json.loads(Path(meeting["reference"]).read_text())
    before, after = scoring.score(meeting, base), scoring.score(meeting, new, base=base)
    return {"set": meeting["set"], "group": meeting["group"], "pieces": piece_figures(reference, base["pieces"], new["pieces"]),
            "lines": {"app": len(base["lines"]), "newer": len(new["lines"])},
            "same_turns": base["turns"] == new["turns"], "rows": {"app": before, "newer": after}}


def recordings(names) -> dict:
    meetings = [m for name in names for m in sets.recordings(name)]
    pool, per = newer_pool(), {}
    try:
        for m in meetings:
            base = saved_app_run(m)
            new = newer_run(m, pool)
            sent = samples_of("recordings", m["id"])
            per[m["id"]] = {**recording_figures(m, base, new), "samples": {k: sent[k] for k in ("pieces", "seen_by_app")}}
            p, r = per[m["id"]]["pieces"], per[m["id"]]["rows"]
            print(f"{m['id']}: empty {p['empty']} (speech {p['empty_speech']}), back {p['back_speech']}+{p['back_no_speech']}, "
                  f"newly empty {p['newly_empty']}, error {100 * r['app']['error']:.2f} -> {100 * r['newer']['error']:.2f}", flush=True)
    finally:
        pool.close()
    pooled = {}
    for name in names:
        ids = [m["id"] for m in meetings if m["set"] == name]
        rows = {k: [per[i]["rows"][k] for i in ids] for k in ("app", "newer")}
        pooled[name] = {"pieces": {k: sum(per[i]["pieces"][k] for i in ids) for k in per[ids[0]]["pieces"]},
                        "app": scoring.pooled(rows["app"]), "newer": scoring.pooled(rows["newer"]),
                        "compare": {m: scoring.compare(rows["app"], rows["newer"], m) for m in ("words", "agree_ref")}}
    return {"versions": versions(), "arm_hash": freeze.arm_hash(ARM), "recordings": per, "sets": pooled}


# ---------------------------------------------------------------- quiet clips

def quiet_clips() -> list[dict]:
    return [json.loads(line) for line in (runner.run_dir() / "data" / "quiet.jsonl").read_text().splitlines() if line.strip()]


def twelve() -> list[str]:
    """The twelve judged clips that may hold faint talk, read from protocol.md."""
    text = (HERE / "protocol.md").read_text()
    part = re.search(r"Twelve judged clips may still hold faint talk:.*?The clips: (.*?)\.\n", text, re.S)[1]
    ids = [s.strip() for s in part.split(",")]
    if len(ids) != 12:
        raise RuntimeError(f"protocol.md names {len(ids)} clips, not twelve")
    return ids


def clip_count(clips: list[dict], stored: dict) -> dict:
    """`stored` is {clip id: {"app": lines, "newer": lines}}. Clips with a stored line under each engine, by clip and by
    stretch of quiet (a made clip has no stretch and counts as its own)."""
    out = {"clips": len(clips), "stretches": len({c.get("stretch") or c["id"] for c in clips})}
    for engine in ("app", "newer"):
        hit = [c for c in clips if stored[c["id"]][engine]]
        out[engine] = len(hit)
        out[f"{engine}_stretches"] = len({c.get("stretch") or c["id"] for c in hit})
    out["gained"] = sum(bool(stored[c["id"]]["newer"] and not stored[c["id"]]["app"]) for c in clips)
    out["lost"] = sum(bool(stored[c["id"]]["app"] and not stored[c["id"]]["newer"]) for c in clips)
    return out


def clip_figures(clips: list[dict], stored: dict, named: list[str]) -> dict:
    """Every figure is over judged clips; `all_clips` is shown beside it."""
    judged = [c for c in clips if c["judged"]]
    voiced = [c for c in judged if c["voice_seconds"] >= 1.0]
    groups = {"judged": judged, "judged_without_the_twelve": [c for c in judged if c["id"] not in named],
              "judged_voiced": voiced, "judged_voiced_without_the_twelve": [c for c in voiced if c["id"] not in named],
              "judged_no_voice": [c for c in judged if c["voice_seconds"] < 1.0],
              "the_twelve": [c for c in judged if c["id"] in named], "judged_made": [c for c in judged if c["source"] == "made"],
              "all_clips": clips}
    return {name: clip_count(group, stored) for name, group in groups.items()}


def clips() -> dict:
    rows = quiet_clips()
    app_pool, pool, stored, ran = engine_pool.EnginePool(runner.run_dir()), newer_pool(), {}, []
    new_texts = {}
    try:
        for n, clip in enumerate(rows, 1):
            base = runner.run_clip(clip, MODEL, BASE_ARM, pool=app_pool)
            pool.seen = []
            new = runner.run_clip(clip, MODEL, ARM, pool=pool)
            note_samples("clips", clip["id"], pool.seen)
            sent = samples_of("clips", clip["id"])
            ran.append((sent["pieces"], sent["seen_by_app"]))
            stored[clip["id"]] = {"app": len(base["lines"]), "newer": len(new["lines"])}
            new_texts[clip["id"]] = " ".join(line["text"] for line in new["lines"])
            if n % 100 == 0:
                print(f"{n} of {len(rows)} clips", flush=True)
        app_decodes = app_pool.misses
    finally:
        pool.close()
        app_pool.close()
    named = twelve()
    by_id = {c["id"]: c for c in rows}
    heard = [i for i in named if stored[i]["newer"]]
    if heard:  # public clips: a line on one of the twelve goes to the listening queue (protocol.md, "Quiet clips")
        listen.add(ARM, [{"id": i, "meeting": i, "start": 0.0, "end": by_id[i]["seconds"], "kind": "quiet-clip",
                          "question": "Does anyone talk in this clip?", "text": new_texts[i]} for i in heard])
    return {"versions": versions(), "arm_hash": freeze.arm_hash(ARM), "figures": clip_figures(rows, stored, named),
            "samples": {"pieces": sum(p for p, _ in ran), "seen_by_app": sum(s for _, s in ran)}, "app_clips_decoded_here": app_decodes,
            "queued_for_listening": heard, "stored": stored}


def main(argv) -> int:
    stage = argv[0]
    print(f"versions: {versions()}", flush=True)
    if stage == "route":
        print(json.dumps(route()), flush=True)
        return 0
    out = {"tune": lambda: recordings(TUNE), "new": lambda: recordings(("new-en",)), "clips": clips}[stage]()
    common.write_json(results_dir() / f"{stage}.json", out)
    print(f"saved {stage}.json", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
