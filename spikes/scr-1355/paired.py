"""The paired set's report (K5): agreement with the reference both ways, line counts, noise labels, checks, speakers. It says
agreement, never word error rate: the reference is another recorder's transcript, not the truth."""
import difflib, json, re, subprocess, tempfile
from pathlib import Path

from common import PAIRED, js_round

HERE = Path(__file__).parent
WORDS = re.compile(r"[a-z0-9']+")
# One fixed rule: a line that is only a bracketed or parenthesised label, closed or not, such as [BLANK_AUDIO] or (static.
NOISE = re.compile(r"^\s*[\[(][^\])]*[\])]?\s*$")
APP_AFTER = "src/ScribeWorks.Mobile/src/transcribe/afterDecode.ts"


def tokens(text):
    return WORDS.findall(text.lower())


def matched(ref, hyp):
    """Which tokens of each side the difflib alignment pairs."""
    a, b = [False] * len(ref), [False] * len(hyp)
    for m in difflib.SequenceMatcher(None, ref, hyp, autojunk=False).get_matching_blocks():
        for k in range(m.size):
            a[m.a + k] = b[m.b + k] = True
    return a, b


def to_after(lines, language):
    """The run's lines in seconds to ts_driver's `after` input: milliseconds, the language, the speaker, the level."""
    out = []
    for l in lines:
        segment = {"startMs": js_round(l["start"] * 1000), "endMs": js_round(l["end"] * 1000), "text": l["text"]}
        if l.get("speaker") is not None and not isinstance(l["speaker"], str):
            segment["speaker"] = l["speaker"]
        if language:
            segment["language"] = language
        out.append({"segment": segment, "levelDb": l.get("levelDb")})
    return {"lines": out}


def after(lines, language, module):
    """Passes lines through a module's createAfterDecode with `node ts_driver.mjs after`; gives lines in seconds again."""
    with tempfile.TemporaryDirectory() as d:
        path = Path(d) / "in.json"
        path.write_text(json.dumps(to_after(lines, language)))
        done = subprocess.run(["node", "--disable-warning=ExperimentalWarning", HERE / "ts_driver.mjs", "after", str(module), str(path)],
                              capture_output=True, text=True, check=True)
    return [{"start": s["startMs"] / 1000, "end": s["endMs"] / 1000, "text": s["text"], "speaker": s.get("speaker"),
             **({"language": s["language"]} if "language" in s else {})} for s in json.loads(done.stdout)["segments"]]


def measure(reference, lines, checks, meeting_id):
    ref_tokens, ref_time, hyp_tokens = [], [], []
    for r in reference:
        for t in tokens(r["text"]):
            ref_tokens.append(t)
            ref_time.append((r["start"] + r["end"]) / 2)
    for l in lines:
        hyp_tokens += tokens(l["text"])
    in_ref, in_hyp = matched(ref_tokens, hyp_tokens)
    out = {
        "agree_ref": sum(in_ref) / max(1, len(in_ref)), "agree_run": sum(in_hyp) / max(1, len(in_hyp)),
        "lines": len(lines), "short": sum(len(tokens(l["text"])) <= 3 for l in lines),
        "noise": sum(bool(NOISE.match(l["text"])) for l in lines),
        "speakers": len({str(l.get("speaker")) for l in lines if l.get("speaker") is not None}),
    }
    for c in checks:
        if c.get("meeting", meeting_id) != meeting_id:
            out[c["name"]] = "-"
        elif "words" in c:
            out[c["name"]] = f"{sum(min(hyp_tokens.count(w), ref_tokens.count(w)) for w in c['words'])}/{sum(ref_tokens.count(w) for w in c['words'])}"
        else:
            idx = [i for i, t in enumerate(ref_time) if c["from"] <= t <= c["to"]]
            out[c["name"]] = f"{sum(in_ref[i] for i in idx)}/{len(idx)}"
    return out


def lines_of(setting, meeting):
    """(lines, why not) for one named setting and meeting."""
    if setting.get("source") == "phone":
        path = PAIRED / "phone" / f"{meeting['id']}.json"
        return (json.loads(path.read_text()), "") if path.exists() else (None, "no phone transcript")
    from pipeline import expand, run_path
    path = run_path(expand([{"model": "whisper-small", "set": "paired", **setting}], {meeting["id"]: meeting})[0])
    return (json.loads(path.read_text())["lines"], "") if path.exists() else (None, "not run yet")


def report(names, meetings, app=None, out=None):
    runs = {k: v for f in sorted(HERE.glob("paired-runs*.json")) for k, v in json.loads(f.read_text()).items()}
    checks = json.loads((PAIRED / "checks.json").read_text())
    head = ("| run | meeting | agreement with the reference | agreement of the run | lines | lines of 3 words or fewer | noise-label lines | speakers | "
            + " | ".join(c["name"] for c in checks) + " |")
    rows = [head, "|" + "---|" * (8 + len(checks))]
    for name in names:
        for m in meetings.values():
            if m["set"] != "paired":
                continue
            lines, why = lines_of(runs[name], m)
            if lines is None:
                rows.append(f"| {name} | {m['id']} | {why} |" + " |" * (6 + len(checks)))
                continue
            versions = [(name, lines)]
            if app:
                versions = [(f"{name} before", lines), (f"{name} after", after(lines, m["language"], Path(app) / APP_AFTER))]
            for label, ls in versions:
                v = measure(json.loads(Path(m["reference"]).read_text()), ls, checks, m["id"])
                rows.append(f"| {label} | {m['id']} | {v['agree_ref']:.1%} | {v['agree_run']:.1%} | {v['lines']} | {v['short']} | {v['noise']} | {v['speakers']} | "
                            + " | ".join(str(v[c["name"]]) for c in checks) + " |")
    text = "\n".join(rows)
    print(text)
    if out:
        Path(out).write_text(text + "\n")
