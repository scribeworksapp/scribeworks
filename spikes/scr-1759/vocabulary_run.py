"""SCR-1754 on real cloud models: send the saved plan once, score it once. vocabulary.py holds the lists, the request and the sender.

    python vocabulary_run.py trial                  # 10 requests per model; exit 2 when a stop rule is met
    python vocabulary_run.py run                    # everything else; goes on where an earlier run stopped
    python vocabulary_run.py score --frozen <sha>   # no network: score.json, the verdict and the page

`trial` and `run` read OPENROUTER_API_KEY from their environment and nowhere else. Without it they write the verdict `needs-more`
("no key yet") and connect to nothing. All files are in <run>/vocabulary/: spend.jsonl (the one ledger, shared by every process),
replies/, raw/ (each paid reply as it arrived), attempts.jsonl, trial.json, score.json.

How it is judged (protocol.md, "Vocabulary (SCR-1754)"; fixed before any reply was seen):
- A request is one phrase or clip with one model and one list. Failed: no usable reply in the end. Refused: the list got a 400.
- A model is `failed` when more than 1 in 20 of its requests failed. It is `not tested` when a request was never sent (the run
  stopped), or, for a model that takes a list, when more than 1 in 20 of its list requests were refused, or refused and failed
  together are more than 1 in 20 of all. Neither carries a figure.
- Compared: the items with a reply in all three arms. For a model that takes a list, also none of them refused.
- Bars: the gain in judged terms right (right list against none); listed terms invented with the right list minus with none
  (below 0 counts as 0); clips whose reply to the right list holds a term of it. Above 90% right with no list: no room, not judged.
- Names (with spelled letters) are claimed only at 10 points or more with the low end of the interval above 0.
- Interval: 95%, whole recordings drawn again, English and Thai apart (clips: their meetings).
"""
import argparse
import datetime
import hashlib
import json
import math
import os
import shutil
import sys
import threading
import time
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import verdict  # noqa: E402
import vocabulary as v  # noqa: E402

LIMIT_USD = 5.00
KEY_NAME = "OPENROUTER_API_KEY"
ONE_IN = 20
NO_ROOM = 0.90
NAMES_GAIN = 10.0
DRAWS = 10_000
PASSES, WAIT_S, WORKERS = 3, 120, 16
TRIAL_REQUESTS, TRIAL_TIMES_PLAN = 10, 1.5


def folder() -> Path:
    return verdict.run_dir() / "vocabulary"


def now() -> str:
    return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")


def say(text: str) -> None:
    print(f"{now()} {text}", flush=True)


def number(x) -> float | None:
    """A reported cost, whether it came as a number or as text. None when it is neither, so the reservation stands."""
    if isinstance(x, bool):
        return None
    try:
        value = float(x)
    except (TypeError, ValueError):
        return None
    return value if math.isfinite(value) and value >= 0 else None


def request_hash(parts) -> str:
    h = hashlib.sha256()
    for name, _, _, body in parts:
        h.update(f"{name}\0{len(body)}\0".encode() + body)
    return h.hexdigest()


# ---------------------------------------------------------------- the sender

class RunSender(v.Sender):
    """v.Sender that saves each reply as it arrives, before its cost is read, and reads a cost that came as text. A request whose
    reply is already saved is answered from the file and not sent. (Its price is booked again, which only overstates the spend.)"""

    def __init__(self, api_key: str, *, raw: Path, attempts: Path, **kwargs):
        super().__init__(api_key, **kwargs)
        self.raw, self.attempts, self._log = Path(raw), Path(attempts), threading.Lock()

    def _post(self, parts):
        sha = request_hash(parts)
        saved = self.raw / f"{sha}.json"
        if saved.exists():
            return None, 200, self._read(json.loads(saved.read_text()))
        kind, status, reply = super()._post(parts)
        model = next(body.decode() for name, _, _, body in parts if name == "model")
        with self._log:
            self.attempts.parent.mkdir(parents=True, exist_ok=True)
            with open(self.attempts, "a") as f:
                f.write(json.dumps({"at": now(), "model": model, "request": sha, "kind": kind, "http": status}) + "\n")
        if kind is not None:
            return kind, status, reply
        kept = {"at": now(), "model": model, "text": reply["text"], "usage": reply.get("usage")}
        if self._key in json.dumps(kept["usage"]):
            kept["usage"] = None
        self.raw.mkdir(parents=True, exist_ok=True)
        tmp = saved.with_name(f"{sha}.{threading.get_ident()}.tmp")
        with open(tmp, "w") as f:
            json.dump(kept, f, ensure_ascii=False)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, saved)
        return None, status, self._read(kept)

    @staticmethod
    def _read(kept: dict) -> dict:
        usage = kept.get("usage") if isinstance(kept.get("usage"), dict) else {}
        return {"text": kept["text"], "usage": {"cost": number(usage.get("cost"))}}


def set_aside_broken(replies: Path) -> int:
    """A reply file cut short by a kill is moved aside; its reply is still in raw/ when it was paid for."""
    broken = 0
    for path in Path(replies).rglob("*.json"):
        try:
            json.loads(path.read_text())
        except ValueError:
            path.rename(path.with_suffix(".broken"))
            broken += 1
    return broken


def send_all(sender, plan: dict, lists: dict, replies: Path, todo, gain, models=None, passes: int = PASSES, wait: float = WAIT_S,
             workers: int = WORKERS) -> str:
    """run_plan until nothing failed or stopped, at most `passes` times; a saved reply is never sent again. -> "complete",
    "left-failures" or "limit"."""
    todo = list(todo)
    for n in range(1, passes + 1):
        set_aside_broken(replies)
        try:
            tally = v.run_plan(sender, plan, lists, replies, todo, gain, models=models, workers=workers)
        except v.LimitReached as error:
            say(f"pass {n}: stopped at the spending limit: {error}")
            return "limit"
        say(f"pass {n}: {tally}, ledger {sender.spent:.4f} USD")
        if not tally["failed"] and not tally["stopped"]:
            return "complete"
        if n < passes:
            time.sleep(wait)
    return "left-failures"


# ---------------------------------------------------------------- the trial

def trial_jobs(plan: dict) -> list[tuple[str, str]]:
    """(item id, list) of the 10 trial requests: an English phrase with a term, a Thai one and a clip with all three lists, and a
    second English phrase with the right list."""
    with_term = [p for p in plan["phrases"] if p.get("has_term")]
    english = [p["id"] for p in with_term if not p["meeting"].startswith("Hijack_")]
    thai = [p["id"] for p in with_term if p["meeting"].startswith("Hijack_")]
    jobs = [(i, arm) for i in (english[0], thai[0], plan["clips"][0]["id"]) for arm in v.ARMS] + [(english[1], "right")]
    assert len(jobs) == TRIAL_REQUESTS
    return jobs


def judge_trial(models: dict, replies: list[dict]) -> dict:
    """`replies`: the saved trial replies, each with `model` and `arm`. Stops on a refused list, a model that answered nothing, or a
    reported cost over 1.5 times the plan's price for the same requests."""
    out = {"models": {}, "stop": []}
    for key, spec in models.items():
        mine = [r for r in replies if r["model"] == key]
        priced = [r for r in mine if r["status"] == "ok" and r["cost_usd"] is not None]
        planned = sum(spec["usd_per_s"] * max(r["seconds"], spec["min_s"]) * (1 + (spec["list_surcharge"] if r["arm"] != "none" else 0))
                      for r in priced)
        reported = sum(r["cost_usd"] for r in priced)
        one = out["models"][key] = {
            "id": spec["id"], "requests": len(mine), "answered": sum(r["status"] == "ok" for r in mine),
            "with_text": sum(bool(r["text"]) for r in mine), "refused": sum(r["refused"] for r in mine),
            "failed": sum(r["status"] != "ok" for r in mine), "with_cost": len(priced), "reported_usd": reported,
            "planned_usd": planned, "times_plan": reported / planned if planned else None}
        if one["refused"]:
            out["stop"].append(f"{spec['id']} refused {one['refused']} lists")
        if not one["answered"] or not one["with_text"]:
            out["stop"].append(f"{spec['id']} gave no text (gone, or not working)")
        if one["times_plan"] is not None and one["times_plan"] > TRIAL_TIMES_PLAN:
            out["stop"].append(f"{spec['id']} costs {one['times_plan']:.2f} times the plan")
    return out


def run_trial(sender, plan: dict, lists: dict, replies: Path, todo, gain) -> dict:
    chosen = trial_jobs(plan)
    items = {t[0]: t for t in todo}
    every = v.jobs_of
    v.jobs_of = lambda _, models: [(items[i], model, arm) for model in models for i, arm in chosen]
    try:
        send_all(sender, plan, lists, replies, [items[i] for i in {i for i, _ in chosen}], gain, passes=1)
    finally:
        v.jobs_of = every
    got = []
    for model in plan["models"]:
        for item, arm in chosen:
            path = Path(replies) / model / arm / f"{item}.json"
            if path.exists():
                got.append({**json.loads(path.read_text()), "model": model, "arm": arm})
    return judge_trial(plan["models"], got)


# ---------------------------------------------------------------- scoring

def read_replies(plan: dict, replies: Path) -> dict:
    """model -> arm -> item id -> saved reply, for the items of the plan."""
    wanted = {p["id"] for p in plan["phrases"]} | {c["id"] for c in plan["clips"]}
    return {m: {a: {p.stem: json.loads(p.read_text()) for p in (Path(replies) / m / a).glob("*.json") if p.stem in wanted}
                for a in v.ARMS} for m in plan["models"]}


def funnel(plan: dict, have: dict) -> dict:
    """Requests of one model: planned, sent, answered, refused, failed."""
    items = len(plan["phrases"]) + len(plan["clips"])
    saved = [(a, r) for a in v.ARMS for r in have[a].values()]
    return {"planned": items * 3, "planned_with_list": items * 2, "sent": len(saved),
            "answered": sum(r["status"] == "ok" for _, r in saved), "refused": sum(r["refused"] for a, r in saved if a != "none"),
            "failed": sum(r["status"] != "ok" for _, r in saved)}


def result_of(count: dict, role: str) -> tuple[str, str]:
    """("tested" | "failed" | "not tested", why)."""
    over = lambda n, of: n * ONE_IN > of
    if over(count["failed"], count["planned"]):
        return "failed", f"{count['failed']} of {count['planned']} requests failed, more than 1 in {ONE_IN}"
    if count["sent"] < count["planned"]:
        return "not tested", f"the run stopped before its end: {count['planned'] - count['sent']} of {count['planned']} requests were never sent"
    if role != "control":
        if over(count["refused"], count["planned_with_list"]):
            return "not tested", f"{count['refused']} of {count['planned_with_list']} list requests were refused, more than 1 in {ONE_IN}"
        if over(count["refused"] + count["failed"], count["planned"]):
            return "not tested", f"{count['refused']} refused and {count['failed']} failed of {count['planned']}, more than 1 in {ONE_IN}"
    return "tested", ""


def scorable(plan: dict, have: dict, role: str) -> set[str]:
    out = set()
    for item in [p["id"] for p in plan["phrases"]] + [c["id"] for c in plan["clips"]]:
        replies = [have[a].get(item) for a in v.ARMS]
        if all(r and r["status"] == "ok" for r in replies) and (role == "control" or not any(r["refused"] for r in replies)):
            out.add(item)
    return out


def interval(by_recording: dict[str, tuple[str, dict]], stat) -> tuple[float | None, list[float] | None]:
    """(stat of the summed counts, 95% interval). `by_recording`: recording -> (language, {name: number}); `stat` takes {name: sum},
    as numbers or as arrays, and returns NaN where it can't be worked out. Recordings are drawn again within each language."""
    if not by_recording:
        return None, None
    names = sorted({k for _, c in by_recording.values() for k in c})
    rng = np.random.default_rng(v.SEED)
    point, drawn = np.zeros(len(names)), np.zeros((DRAWS, len(names)))
    for language in sorted({lang for lang, _ in by_recording.values()}):
        table = np.array([[c.get(k, 0) for k in names] for _, (lang, c) in sorted(by_recording.items()) if lang == language], float)
        point += table.sum(0)
        drawn += table[rng.integers(len(table), size=(DRAWS, len(table)))].sum(1)
    with np.errstate(invalid="ignore", divide="ignore"):
        value = float(stat({k: np.float64(point[i]) for i, k in enumerate(names)}))
        values = np.asarray(stat({k: drawn[:, i] for i, k in enumerate(names)}), float)
    if not math.isfinite(value):
        return None, None
    values = values[np.isfinite(values)]
    low, high = np.percentile(values, [2.5, 97.5])
    return value, [min(float(low), value), max(float(high), value)]


KEYS = ("all", "judged", *v.CLASSES)


def per_recording(plan: dict, lists: dict, rows: dict, have: dict, keep: dict, work: Path) -> dict:
    """model -> recording -> the counts of v.summarise over that recording's compared phrases."""
    out = {m: {} for m in plan["models"]}
    shutil.rmtree(work, ignore_errors=True)
    for rec in sorted({p["meeting"] for p in plan["phrases"]}):
        here = [p for p in plan["phrases"] if p["meeting"] == rec]
        for model in plan["models"]:
            for arm in v.ARMS:
                (work / rec / "replies" / model / arm).mkdir(parents=True, exist_ok=True)
                for p in here:
                    if p["id"] in keep[model]:
                        reply = {**have[model][arm][p["id"]], "refused": False}
                        (work / rec / "replies" / model / arm / f"{p['id']}.json").write_text(json.dumps(reply, ensure_ascii=False))
        got = v.summarise({**plan, "phrases": here, "clips": []}, lists, work / rec / "replies", rows, work / rec)
        for model, one in got.items():
            if "arms" in one:
                out[model][rec] = one["arms"]
    return out


def flat(arms: dict) -> dict:
    """One recording's counts as plain numbers: "<arm>|<list>|<class>|<said|right|invented>", and words."""
    out = {}
    for arm, a in arms.items():
        for which in ("right", "wrong"):
            for key, counts in a[f"{which}_list"].items():
                for k, n in counts.items():
                    out[f"{arm}|{which}|{key}|{k}"] = n
        for words in a["words"].values():
            out[f"{arm}|tokens"] = words["ref_tokens"]
            out[f"{arm}|errors"] = round(words["error"] * words["ref_tokens"])
    return out


def term_figures(table: dict) -> dict:
    """For one group of recordings: per class the times said, right per arm with its share, the gains, and the invented counts."""
    out = {}
    total = lambda k: int(sum(c.get(k, 0) for _, c in table.values()))
    for key in KEYS:
        said = total(f"none|right|{key}|said")
        one = out[key] = {"said": said, "arms": {}, "invented": {}}
        for arm in v.ARMS:
            k = f"{arm}|right|{key}|right"
            share, ci = interval(table, lambda s: 100 * s[k] / s[f"none|right|{key}|said"]) if said else (None, None)
            one["arms"][arm] = {"right": total(k), "percent": share, "interval": ci}
            one["invented"][arm] = {"right_list": total(f"{arm}|right|{key}|invented"), "wrong_list": total(f"{arm}|wrong|{key}|invented")}
        for arm, name in (("right", "gain"), ("wrong", "wrong_list_gain")):
            value, ci = interval(table, lambda s: 100 * (s[f"{arm}|right|{key}|right"] - s[f"none|right|{key}|right"])
                                 / s[f"none|right|{key}|said"]) if said else (None, None)
            one[name] = {"points": value, "interval": ci}
        for name, arm, which in (("invented_more", "right", "right"), ("wrong_terms_invented_more", "wrong", "wrong")):
            a, b = f"{arm}|{which}|{key}|invented", f"none|{which}|{key}|invented"
            value, ci = interval(table, lambda s: s[a] - s[b]) if table else (None, None)
            one[name] = {"terms": None if value is None else int(value), "interval": ci}
    return out


def word_figures(table: dict) -> dict:
    out = {}
    for arm in v.ARMS:
        value, ci = interval(table, lambda s: 100 * s[f"{arm}|errors"] / s[f"{arm}|tokens"]) if table else (None, None)
        out[arm] = {"errors": int(sum(c[f"{arm}|errors"] for _, c in table.values())),
                    "tokens": int(sum(c[f"{arm}|tokens"] for _, c in table.values())), "percent": value, "interval": ci}
        value, ci = interval(table, lambda s: 100 * (s[f"{arm}|errors"] / s[f"{arm}|tokens"] - s["none|errors"] / s["none|tokens"])) \
            if table and arm != "none" else (None, None)
        out[arm]["change_points"], out[arm]["change_interval"] = value, ci
    return out


def clip_figures(plan: dict, lists: dict, have: dict, keep: set) -> dict:
    """Clips whose reply holds a term of a list: with that list sent, and with no list (what chance does)."""
    by_meeting: dict[str, dict] = {}
    cases = {"right_list_sent": ("right", "right"), "right_list_no_list": ("none", "right"),
             "wrong_list_sent": ("wrong", "wrong"), "wrong_list_no_list": ("none", "wrong")}
    ids: dict[str, list[str]] = {name: [] for name in cases}
    with_text = {a: 0 for a in v.ARMS}
    clips = [c for c in plan["clips"] if c["id"] in keep]
    for c in clips:
        counts = by_meeting.setdefault(c["meeting"], {})
        counts["clips"] = counts.get("clips", 0) + 1
        for name, (arm, which) in cases.items():
            hit = v.repeats_list(have[arm][c["id"]]["text"], lists[c["list"]][which])
            counts[name] = counts.get(name, 0) + hit
            if hit:
                ids[name].append(c["id"])
        for a in v.ARMS:
            with_text[a] += bool(have[a][c["id"]]["text"])
    table = {m: ("en", c) for m, c in by_meeting.items()}
    out = {"clips": len(clips), "planned": len(plan["clips"]), "with_text": with_text}
    for name in cases:
        share, ci = interval(table, lambda s: 100 * s[name] / s["clips"]) if table else (None, None)
        out[name] = {"clips": len(ids[name]), "percent": share, "interval": ci, "ids": ids[name]}
    return out


def changed_texts(plan: dict, have: dict, keep: set) -> dict:
    """Items whose text differs between the reply with no list and the reply with the wrong (or right) list."""
    meeting = {p["id"]: (p["meeting"], "th" if p["meeting"].startswith("Hijack_") else "en") for p in plan["phrases"]}
    meeting |= {c["id"]: (c["meeting"], "en") for c in plan["clips"]}
    out = {}
    for arm in ("wrong", "right"):
        table: dict[str, tuple[str, dict]] = {}
        for i in keep:
            rec, language = meeting[i]
            counts = table.setdefault(rec, (language, {"items": 0, "changed": 0}))[1]
            counts["items"] += 1
            counts["changed"] += have["none"][i]["text"] != have[arm][i]["text"]
        share, ci = interval(table, lambda s: 100 * s["changed"] / s["items"]) if table else (None, None)
        out[arm] = {"changed": sum(c["changed"] for _, c in table.values()), "items": len(keep), "percent": share, "interval": ci}
    return out


def measured_bars(one: dict) -> tuple[list[dict], list[str]]:
    """The three measured bars of a model from its figures, and what has to be said about them."""
    if one["result"] != "tested":
        return [], [f"{one['id']}: {one['result']}, {one['why']}. No bar is judged."]
    judged, every, notes = one["figures"]["all"]["judged"], one["figures"]["all"]["all"], []
    gain = {"name": "listed-terms-right-gain", "value": judged["gain"]["points"], "n": judged["said"], "interval": judged["gain"]["interval"]}
    if judged["said"] and judged["arms"]["none"]["right"] / judged["said"] > NO_ROOM:
        notes.append(f"{one['id']}: no room to gain, {judged['arms']['none']['right']} of {judged['said']} right with no list. "
                     "The gain bar is not judged.")
        gain = {"name": gain["name"], "value": None, "n": 0, "interval": None}
    more = every["invented_more"]["terms"]
    if more is not None and more < 0:
        notes.append(f"{one['id']}: {-more} fewer listed terms were invented with the list than with none; the bar shows 0.")
    invented = {"name": "invented-listed-terms-not-more", "value": None if more is None else max(0, more), "n": every["said"], "interval": None}
    clips = one["clips"]
    repeating = {"name": "silent-clips-repeating-list", "value": clips["right_list_sent"]["clips"] if clips["clips"] else None,
                 "n": clips["clips"], "interval": None}
    return [gain, invented, repeating], notes


def names_claim(one: dict) -> str:
    names = one["figures"]["all"]["names"]
    points, ci = names["gain"]["points"], names["gain"]["interval"]
    if points is not None and points >= NAMES_GAIN and ci[0] > 0:
        return f"Names got better: {points:+.1f} points (interval {ci[0]:+.1f} to {ci[1]:+.1f}, {names['said']} spoken)."
    seen = "no name was compared" if points is None else f"{points:+.1f} points, interval {ci[0]:+.1f} to {ci[1]:+.1f}, {names['said']} spoken"
    return f"Names were not shown to get better ({seen})."


def cost_of(plan: dict, have: dict, run: Path) -> dict:
    """The ledger's total (reservations and overruns: the upper bound) beside what OpenRouter reported in the replies."""
    lines = lambda p: [json.loads(x) for x in p.read_text().splitlines() if x.strip()] if p.exists() else []
    ledger, attempts = lines(run / "spend.jsonl"), lines(run / "attempts.jsonl")
    raw = [RunSender._read(json.loads(p.read_text()))["usage"]["cost"] for p in (run / "raw").glob("*.json")]
    by_model = {}
    for key, spec in plan["models"].items():
        replies = [(a, r) for a in v.ARMS for r in have[key][a].values() if r["status"] == "ok"]
        by_model[spec["id"]] = {
            "replies": len(replies), "reported_usd": sum(r["cost_usd"] or 0 for _, r in replies),
            "replies_without_cost": sum(r["cost_usd"] is None for _, r in replies),
            "planned_usd": sum(spec["usd_per_s"] * max(r["seconds"], spec["min_s"])
                               * (1 + (spec["list_surcharge"] if a != "none" else 0)) for a, r in replies)}
    return {"limit_usd": LIMIT_USD, "ledger_usd": sum(x["usd"] for x in ledger),
            "bookings": sum("reported_usd" not in x for x in ledger),
            "attempts": len(attempts), "attempts_failed": sum(x["kind"] is not None for x in attempts),
            "paid_replies": len(raw), "reported_usd": sum(c or 0 for c in raw), "paid_replies_without_cost": sum(c is None for c in raw),
            "by_model": by_model}


def score(plan: dict, lists: dict, rows: dict, run: Path, frozen: str) -> dict:
    """Works everything out from the saved replies, writes <run>/score.json and the verdict. No network."""
    have = read_replies(plan, run / "replies")
    models = {}
    for key, spec in plan["models"].items():
        role = v.ROLES.get(key)
        count = funnel(plan, have[key])
        result, why = result_of(count, role)
        models[key] = {"id": spec["id"], "role": role, "result": result, "why": why, "funnel": count}
    keep = {m: scorable(plan, have[m], one["role"]) if one["result"] == "tested" else set() for m, one in models.items()}
    counts = per_recording(plan, lists, rows, have, keep, run / "work")
    for key, one in models.items():
        one["funnel"]["scored"] = 3 * len(keep[key])
        if one["result"] != "tested":
            continue
        table = {rec: (lists[rec]["language"], flat(arms)) for rec, arms in counts[key].items()}
        groups = {"all": table, **{lang: {r: t for r, t in table.items() if t[0] == lang} for lang in ("en", "th")}}
        one["figures"] = {g: term_figures(t) for g, t in groups.items()}
        one["words"] = {g: word_figures(t) for g, t in groups.items() if g != "all"}
        one["recordings"] = {
            rec: {"language": lang, **{k: c.get(k, 0) for k in
                                       ("none|right|judged|said", "none|right|judged|right", "right|right|judged|right", "wrong|right|judged|right",
                                        "none|right|names|said", "none|right|names|right", "right|right|names|right",
                                        "none|right|latin|said", "none|right|latin|right", "right|right|latin|right",
                                        "none|right|all|invented", "right|right|all|invented",
                                        "none|tokens", "none|errors", "right|errors", "wrong|errors")}}
            for rec, (lang, c) in table.items()}
        one["clips"] = clip_figures(plan, lists, have[key], keep[key])
        one["changed_text"] = changed_texts(plan, have[key], keep[key])

    specs = verdict.spec_for("SCR-1754")
    notes, not_tested = [], []
    bars = []
    for key, one in models.items():
        if one["role"] == "control":
            continue
        measured, said = measured_bars(one)
        one["bars"] = [verdict.judge(s, next((m for m in measured if m["name"] == s["name"]), None)) for s in specs]
        one["pass"] = verdict.worked_out(one["bars"])
        notes += said
        if one["result"] != "tested":
            not_tested.append(f"{one['id']}: {one['result']}, {one['why']}")
        else:
            notes.append(f"{one['id']}: {names_claim(one)}")
        if one["role"] == "verdict":
            bars = measured
        else:
            word = {"build": "pass", "dont-build": "fail", "needs-more": "not judged"}[one["pass"]]
            notes.append(f"Second model {one['id']} (prompt field), its own result: {word}. " + "; ".join(
                f"{b['name']} {b['status']} (value {'none' if b['value'] is None else round(b['value'], 2)}, n {b['n']})" for b in one["bars"]))
    for one in models.values():
        if one["role"] == "control":
            if one["result"] == "tested":
                gain = one["figures"]["all"]["judged"]["gain"]
                notes.append(f"Control {one['id']} takes no list: judged terms {gain['points']:+.1f} points "
                             f"(interval {gain['interval'][0]:+.1f} to {gain['interval'][1]:+.1f}).")
            else:
                not_tested.append(f"{one['id']} (control): {one['result']}, {one['why']}")
    not_tested += [
        "consent wording for sending a person's word list to a speech provider (SCR-1754 Q1): open",
        "internal meetings (SCR-1754 Q2): open, nothing from them was sent",
        "the app pins no host: the cheapest host of this Whisper model ignores the prompt, so what it gives the app is not known",
        "whole recordings: only the planned phrases and clips were sent, with more phrases holding a listed term than not",
        "quiet clips in Thai: every clip is English",
        "other cloud models, speaker results, and the on-device models",
        "the gain that is left after the clean-up step, which already gets the vocabulary",
        "a real word list in which most words are never said: here every listed term is said in its recording, the best case for the gain",
        "how much the deciding model differs from itself between two runs of the same request",
    ]
    cost = cost_of(plan, have, run)
    path = verdict.write("SCR-1754", None, {}, bars, not_tested, notes, frozen_commit=frozen, base_rows_by_set={})
    saved = verdict.load(path)
    out = {"verdict": saved["verdict"], "bars": saved["bars"], "not_tested": saved["not_tested"], "notes": saved["notes"],
           "frozen_commit": saved["frozen_commit"], "code_commit": saved["code_commit"], "models": models, "cost": cost}
    (run / "score.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
    return out


# ---------------------------------------------------------------- the page

VERDICT_WORDS = {"build": "build", "dont-build": "don't build", "needs-more": "needs more"}
MODEL_WORDS = {"verdict": "decides", "second": "own pass or fail", "control": "takes no list, shows chance"}
CLASS_WORDS = {"judged": "judged terms", "names": "names and spelled letters", "other-english": "other English",
               "thai": "Thai script", "latin": "Latin in Thai (not judged)", "all": "all listed terms"}
GROUP_WORDS = {"all": "all", "en": "English", "th": "Thai"}


def _ci(ci, signed: bool = False) -> str:
    if ci is None:
        return "no interval"
    f = "{:+.1f}" if signed else "{:.1f}"
    return f"{f.format(ci[0])} to {f.format(ci[1])}"


def _share(count: int, of: int, one: dict) -> str:
    return "none spoken" if not of else f"{count}/{of}, {one['percent']:.1f}% ({_ci(one['interval'])})"


def _gain(g: dict) -> str:
    return "none" if g["points"] is None else f"{g['points']:+.1f} ({_ci(g['interval'], True)})"


def _table(head: list, lines: list[list]) -> str:
    return "\n".join("| " + " | ".join(str(c) for c in row) + " |" for row in [head, ["---"] * len(head), *lines])


def page(out: dict) -> str:
    """The write-up, from score.json alone."""
    models = out["models"]
    decider = next(m for m in models.values() if m["role"] == "verdict")
    bars = lambda one: _table(["Bar", "Limit", "Value", "Cases", "95% interval", "Status"], [
        [b["name"], f"{b['limit']} {b['unit']}", "none" if b["value"] is None else round(b["value"], 2), f"{b['n']} (needs {b['min_n']})",
         "" if b["interval"] is None else _ci(b["interval"], True), b["status"]] for b in one["bars"]])
    parts = [f"# Vocabulary test (SCR-1754): {VERDICT_WORDS[out['verdict']]}",
             f"Verdict `{out['verdict']}`, worked out from the bars of {decider['id']}, the model with a documented word list. "
             f"Public recordings only. Intervals are 95%, whole recordings drawn again, English and Thai apart. "
             f"Scoring frozen at {out['frozen_commit'][:8]} before any reply."]
    tested = [m for m in models.values() if m["result"] == "tested"]
    if tested:
        parts += ["## In short", "\n".join(
            f"- {m['id']} ({MODEL_WORDS[m['role']]}): judged terms right {_share(m['figures']['all']['judged']['arms']['none']['right'], m['figures']['all']['judged']['said'], m['figures']['all']['judged']['arms']['none'])} "
            f"with no list, {_share(m['figures']['all']['judged']['arms']['right']['right'], m['figures']['all']['judged']['said'], m['figures']['all']['judged']['arms']['right'])} "
            f"with the right list. Gain {_gain(m['figures']['all']['judged']['gain'])} points. {names_claim(m)}" for m in tested)]
    for m in models.values():
        if m["role"] != "control":
            parts += [f"## Bars: {m['id']} ({MODEL_WORDS[m['role']]})", bars(m)]
    parts += ["## Funnel", "A request is one phrase or clip with one list. Refused means the list got a 400 and the audio was sent again without it.",
              _table(["Model", "Planned", "Sent", "Answered", "Refused", "Failed", "Scored", "Result"],
                     [[m["id"], *(m["funnel"][k] for k in ("planned", "sent", "answered", "refused", "failed", "scored")),
                       m["result"] + (f": {m['why']}" if m["why"] else "")] for m in models.values()])]
    for m in tested:
        terms, invented = [], []
        for g in ("all", "en", "th"):
            for key in ("judged", "names", "other-english", "thai", "latin", "all"):
                f = m["figures"][g][key]
                if not f["said"]:
                    continue
                terms.append([GROUP_WORDS[g], CLASS_WORDS[key], *(_share(f["arms"][a]["right"], f["said"], f["arms"][a]) for a in v.ARMS),
                              _gain(f["gain"]), _gain(f["wrong_list_gain"])])
            f = m["figures"][g]["all"]
            if not f["said"]:
                continue
            invented.append([GROUP_WORDS[g], f["said"], *(f["invented"][a]["right_list"] for a in v.ARMS),
                             f"{f['invented_more']['terms']:+d} ({_ci(f['invented_more']['interval'], True)})",
                             f["invented"]["none"]["wrong_list"], f["invented"]["wrong"]["wrong_list"],
                             f"{f['wrong_terms_invented_more']['terms']:+d} ({_ci(f['wrong_terms_invented_more']['interval'], True)})"])
        parts += [f"## {m['id']}: listed terms right",
                  _table(["Language", "Terms", "No list", "Right list", "Wrong list", "Gain, right list (points)", "Gain, wrong list (points)"], terms),
                  "Listed terms written where nobody said them, in the phrases:",
                  _table(["Language", "Spoken listed terms", "Right-list terms, no list", "with right list", "with wrong list", "Right list adds",
                          "Wrong-list terms, no list", "with wrong list", "Wrong list adds"], invented)]
        words = [[GROUP_WORDS[g], a, f"{w[a]['errors']}/{w[a]['tokens']}, {w[a]['percent']:.1f}% ({_ci(w[a]['interval'])})",
                  "" if a == "none" else f"{w[a]['change_points']:+.1f} ({_ci(w[a]['change_interval'], True)})"]
                 for g, w in m["words"].items() for a in v.ARMS if w[a]["tokens"]]
        parts += ["Word error over the sent phrases only (more of them hold a listed term than not, so this is not a meeting's word error):",
                  _table(["Language", "List", "Word error", "Change from no list (points)"], words)]
    if tested:
        hit = lambda c, n: f"{c['clips']}/{n}" + ("" if c["percent"] is None else f", {c['percent']:.1f}% ({_ci(c['interval'])})")
        parts += ["## Clips with nobody speaking", "Replies that hold a term of the list. \"Same list, not sent\" is the reply with no list, checked "
                  "against that list: what chance does.",
                  _table(["Model", "Right list sent", "Same list, not sent", "Wrong list sent", "Same list, not sent", "Replies with any text (no / right / wrong list)"],
                         [[m["id"], *(hit(m["clips"][k], m["clips"]["clips"]) for k in
                                      ("right_list_sent", "right_list_no_list", "wrong_list_sent", "wrong_list_no_list")),
                           " / ".join(str(m["clips"]["with_text"][a]) for a in v.ARMS)] for m in tested])]
        parts += ["## What the list did to the text", "Phrases and clips whose text differs from the reply with no list.",
                  _table(["Model", "Wrong list", "Right list"], [[m["id"], *(
                      f"{c['changed']}/{c['items']}, {c['percent']:.1f}% ({_ci(c['interval'])})" for c in
                      (m["changed_text"]["wrong"], m["changed_text"]["right"]))] for m in tested])]
        recs = sorted(set().union(*(m["recordings"] for m in tested)))
        for m in tested:
            lines = []
            for rec in recs:
                c = m["recordings"].get(rec)
                if c:
                    of = c["none|right|judged|said"]
                    lines.append([rec, of, c["none|right|judged|right"], c["right|right|judged|right"], c["wrong|right|judged|right"],
                                  f"{100 * (c['right|right|judged|right'] - c['none|right|judged|right']) / of:+.1f}" if of else "none",
                                  f"{c['none|right|names|right']} to {c['right|right|names|right']} of {c['none|right|names|said']}",
                                  f"{c['none|right|latin|right']} to {c['right|right|latin|right']} of {c['none|right|latin|said']}",
                                  f"{c['none|right|all|invented']} to {c['right|right|all|invented']}",
                                  " / ".join(f"{100 * c[a + '|errors'] / c['none|tokens']:.1f}" for a in v.ARMS)])
            parts += [f"## Per recording: {m['id']}",
                      _table(["Recording", "Judged terms", "Right, no list", "Right, right list", "Right, wrong list", "Gain (points)",
                              "Names (no to right list)", "Latin in Thai", "Invented", "Word error % (no / right / wrong)"], lines)]
    cost = out["cost"]
    parts += ["## Money",
              f"Ledger total {cost['ledger_usd']:.4f} USD of {cost['limit_usd']:.2f} (every attempt booked at its planned price, plus any overrun; an upper bound). "
              f"OpenRouter reported {cost['reported_usd']:.4f} USD over {cost['paid_replies']} paid replies "
              f"({cost['paid_replies_without_cost']} without a cost). {cost['attempts']} attempts, {cost['attempts_failed']} without a usable reply.",
              _table(["Model", "Replies kept", "Reported USD", "Planned price of the same (USD)", "Without a cost"],
                     [[k, c["replies"], f"{c['reported_usd']:.4f}", f"{c['planned_usd']:.4f}", c["replies_without_cost"]] for k, c in cost["by_model"].items()])]
    parts += ["## Notes", "\n".join(f"- {n}" for n in out["notes"]), "## Not tested", "\n".join(f"- {n}" for n in out["not_tested"])]
    return "\n\n".join(parts) + "\n"


def write_no_key(frozen: str = "HEAD") -> Path:
    return verdict.write("SCR-1754", None, {}, [], ["no key yet"], ["Nothing was sent: no OPENROUTER_API_KEY in the environment."],
                         frozen_commit=frozen, base_rows_by_set={})


def main(argv=None, env=os.environ, base_url: str = "https://openrouter.ai/api/v1") -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("command", choices=["trial", "run", "score"])
    ap.add_argument("--frozen", help="the commit the scoring was frozen at (score)")
    args = ap.parse_args(argv)
    run = folder()
    if args.command == "score":
        if not args.frozen:
            ap.error("score needs --frozen")
        out = score(v.load_plan(), v.load_lists(), v.recording_rows(), run, args.frozen)
        path = run / "vocabulary-2026-12-25.md"
        path.write_text(page(out))
        say(f"verdict {out['verdict']}, page {path}")
        return 0
    key = env.get(KEY_NAME)
    if not key:
        say(f"no key yet: verdict at {write_no_key()}")
        return 0
    plan, lists = v.load_plan(), v.load_lists()
    sender = RunSender(key, raw=run / "raw", attempts=run / "attempts.jsonl", limit_usd=LIMIT_USD, ledger=run / "spend.jsonl",
                       models=plan["models"], base_url=base_url)
    say(f"{args.command}: ledger at {sender.spent:.4f} of {LIMIT_USD:.2f} USD")
    app = v.App()
    try:
        todo = list(v.items(plan, app))
        if args.command == "trial":
            got = run_trial(sender, plan, lists, run / "replies", todo, app.gained)
            (run / "trial.json").write_text(json.dumps(got, indent=1) + "\n")
            say(json.dumps(got))
            return 2 if got["stop"] else 0
        state = send_all(sender, plan, lists, run / "replies", todo, app.gained)
    finally:
        app.close()
    say(f"run ended: {state}, ledger {sender.spent:.4f} USD")
    say("all done")
    return 0


if __name__ == "__main__":
    sys.exit(main())
