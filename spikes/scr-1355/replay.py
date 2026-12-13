#!/usr/bin/env python3
"""SCR-1359: the wait after stop, worked out by replaying a recording against measured processing seconds.

  replay.py check             made-up cases with answers worked out by hand
  replay.py demo              the tables, filled with MADE-UP speeds
  replay.py report [MODEL]    the tables from results/timing, for every model with enough runs; also written to results/replay
  replay.py memory            peak memory of the timing runs (measured)

Every wait is CALCULATED. Only the seconds it starts from are measured.

The approaches:
  at stop              everything at stop, as today: speaker windows, join, load the speech model, transcribe.
  by window            a speaker window runs once its audio has passed. Its phrases wait for it, then are transcribed.
  straight away        a phrase is transcribed whole once it closes. Speaker windows run alongside, the join and the
                       assignment of lines come at the end.
  straight away, twice  the same, and when a window's speakers are known its phrases that hold two or more of them are cut at
                       the turns and decoded again. For a model that gives no word times.

Rules of the replay:
  - A job that has started runs to its end (sherpa-onnx can't stop a speaker window; the app stops between phrases).
  - One worker: jobs take turns. "window first" and "phrases first" say which goes first when both wait. Second decodes come after
    first ones. Within a kind, oldest first.
  - Two at once: one lane for speakers and one for speech. While both are busy each is slower by its measured contention.
  - A phrase is let go when timing.py's closing_times says the cutter would. It belongs to the window its last moment is in.
  - With a run cut at turns, "by window" cuts at the speakers joined over the windows so far, "at stop" over all of them.
  - The speaker models are loaded again for every window, as the app does. The speech model is loaded once: at stop for "at stop",
    at the start of the recording for the others.
  - Slowdown multiplies every second of processing, loads included. --speakers-ratio and --speech-ratio multiply one kind.
  - Not in it: reading the compressed file, the recorder's own load, heat, and pauses for heat or battery.
"""
import argparse, contextlib, json, math, random, statistics, sys
from collections import deque
from dataclasses import dataclass, field, replace
from pathlib import Path

HERE = Path(__file__).parent
EPS = 1e-9
AT_STOP, BY_WINDOW, STRAIGHT, TWICE = "at stop", "by window", "straight away", "straight away, twice"
WINDOW_FIRST, PHRASES_FIRST, TWO = "one, window first", "one, phrases first", "two at once"


# ---------------------------------------------------------------- what goes in

@dataclass(frozen=True)
class Phrase:
    start: float
    end: float
    close: float  # when the cutter hands it over
    whole: float  # processing seconds in one piece
    # {window minutes: processing seconds}, as a run cut at turns would cut it:
    cut: dict = field(default_factory=dict)  # at the turns of all windows
    live: dict = field(default_factory=dict)  # at the turns known when its window is done
    again: dict = field(default_factory=dict)  # the second decode: its pieces if there are two or more, else 0

    def times(self, f):
        return replace(self, whole=self.whole * f, **{k: {m: s * f for m, s in getattr(self, k).items()} for k in ("cut", "live", "again")})


@dataclass(frozen=True)
class Plan:
    """One recording at one setting, and the processing seconds of each of its chunks at slowdown 1."""
    name: str
    stop: float
    phrases: tuple
    windows: dict  # {minutes: ((start, end, processing seconds), ...)}
    load_speakers: float = 0.0  # for each window
    load_speech: float = 0.0
    join_s: float = 0.0
    assign_s: float = 0.0
    segment_s: float = 0.0  # cutting the whole recording into phrases, at stop; spread over the recording otherwise
    contention: tuple | None = None  # (speakers, speech): how many times slower each is while the other runs
    twice: bool = False  # the fourth approach makes sense: cut at turns, and no word times

    def slowed(self, speakers: float, speech: float):
        return replace(
            self, phrases=tuple(p.times(speech) for p in self.phrases),
            windows={m: tuple((a, b, s * speakers) for a, b, s in w) for m, w in self.windows.items()},
            load_speakers=self.load_speakers * speakers, join_s=self.join_s * speakers,
            load_speech=self.load_speech * speech, assign_s=self.assign_s * speech, segment_s=self.segment_s * speech)

    def stopped_at(self, stop: float):
        """The same recording stopped earlier. A chunk cut short costs its share of seconds by length."""
        def part(a, b):
            return (min(b, stop) - a) / (b - a)
        return replace(
            self, stop=stop, segment_s=self.segment_s * stop / self.stop,
            phrases=tuple(replace(p.times(part(p.start, p.end)), end=min(p.end, stop), close=min(p.close, stop))
                          for p in self.phrases if p.start < stop - EPS),
            windows={m: tuple((a, min(b, stop), s * part(a, b)) for a, b, s in w if a < stop - EPS) for m, w in self.windows.items()})

    def repeated(self, times: int):
        """The recording played `times` times over. Windows keep their place only when its length is a whole number of them."""
        at = [k * self.stop for k in range(times)]
        return replace(
            self, stop=self.stop * times, segment_s=self.segment_s * times,
            phrases=tuple(replace(p, start=p.start + t, end=p.end + t, close=p.close + t) for t in at for p in self.phrases),
            windows={m: tuple((a + t, b + t, s) for t in at for a, b, s in w) for m, w in self.windows.items()})

    def lasting(self, stop: float):
        """Played over until `stop`. Every phrase keeps its measured seconds; windows are laid out again, at their average cost."""
        longer = self.repeated(math.ceil(stop / self.stop))
        windows = {}
        for m, w in self.windows.items():
            rate = sum(s for _, _, s in w) / sum(b - a for a, b, _ in w)
            windows[m] = tuple((a, a + m * 60, rate * m * 60) for a in range(0, math.ceil(longer.stop), int(m * 60)))
        return replace(longer, windows=windows).stopped_at(stop)


# ---------------------------------------------------------------- the replay

@dataclass
class Job:
    kind: str  # speakers | speech | again
    work: float  # processing seconds with nothing else running
    ready: float  # its audio is there
    after: tuple = ()  # jobs (by number) that must be done first
    audio: float = 0.0  # seconds of audio in it, for the backlog; 0 for loads, the join, the assignment and second decodes
    start: float = math.nan
    finish: float = math.nan


def run_jobs(jobs, policy, contention=None):
    """Fills in start and finish. Time moves from one event to the next: a job ends, or a waiting job's audio is there.
    Each kind is a queue in the order listed, which is the order its audio arrives in."""
    two = policy == TWO
    if two and contention is None:
        raise ValueError("two at once needs the measured contention")
    slower = dict(zip(("speakers", "speech"), contention or (1, 1)))
    order = ("speech", "again", "speakers") if policy == PHRASES_FIRST else ("speakers", "speech", "again")
    queues = {kind: deque(i for i, j in enumerate(jobs) if j.kind == kind) for kind in order}
    lanes = {"speakers": ("speakers",), "speech": ("speech", "again")} if two else {"any": order}
    done, running, now = set(), {}, 0.0  # running: {lane: [job number, work left]}
    while running or any(queues.values()):
        for lane, kinds in lanes.items():
            if lane in running:
                continue
            for kind in kinds:
                i = queues[kind][0] if queues[kind] else None
                if i is not None and jobs[i].ready <= now + EPS and done.issuperset(jobs[i].after):
                    queues[kind].popleft()
                    jobs[i].start = now
                    running[lane] = [i, jobs[i].work]
                    break
        speed = {lane: 1 / slower[lane] if len(running) == 2 else 1.0 for lane in running}
        steps = [(left / speed[lane], lane) for lane, (_, left) in running.items()]
        later = [jobs[q[0]].ready - now for q in queues.values() if q and jobs[q[0]].ready > now + EPS]
        if not steps and not later:
            raise RuntimeError("the jobs wait for each other")
        step, lane = min(steps, default=(math.inf, None))
        if later and min(later) < step - EPS:
            step, lane = min(later), None
        now += step
        for name in running:
            running[name][1] -= step * speed[name]
        if lane is not None:
            i = running.pop(lane)[0]
            jobs[i].finish = now
            done.add(i)
    return jobs


def jobs_for(plan: Plan, approach: str, minutes):
    windows, jobs = plan.windows[minutes], []

    def add(*args):
        jobs.append(Job(*args))
        return len(jobs) - 1

    if approach == AT_STOP:
        # One long chain, so the policy makes no difference.
        last = ()
        for a, b, s in windows:
            last = (add("speakers", plan.load_speakers + s, plan.stop, last, b - a),)
        last = (add("speakers", plan.join_s, plan.stop, last),)
        last = (add("speech", plan.load_speech + plan.segment_s, plan.stop, last),)
        for p in plan.phrases:
            last = (add("speech", p.cut[minutes], plan.stop, last, p.end - p.start),)
        return jobs

    loaded = add("speech", plan.load_speech, 0.0)
    found = [add("speakers", plan.load_speakers + s, b, (), b - a) for a, b, s in windows]
    said, k = [], 0
    for p in plan.phrases:
        while p.end > windows[k][1] + EPS:
            k += 1
        known = max(p.close, windows[k][1])
        if approach == BY_WINDOW:
            said.append(add("speech", p.live[minutes], known, (loaded, found[k]), p.end - p.start))
        else:
            said.append(add("speech", p.whole, p.close, (loaded,), p.end - p.start))
            if approach == TWICE and p.again[minutes]:
                said.append(add("again", p.again[minutes], known, (found[k], said[-1])))
    joined = add("speakers", plan.join_s, plan.stop, tuple(found))
    add("speech", plan.assign_s, plan.stop, (joined, *said))
    return jobs


def backlog(jobs, kind, stop, since=None):
    """(largest, average) seconds of audio that could be processed but isn't yet, from 0 to stop. `since` replaces each job's
    ready time: "at stop" only starts then, but the audio is there long before."""
    steps, area = [], 0.0
    for n, j in enumerate(jobs):
        if j.kind != kind or not j.audio:
            continue
        a = j.ready if since is None else since[n]
        b = min(j.finish, stop)
        if b > a + EPS or a >= stop - EPS:
            steps += [(a, 1, j.audio), (j.finish, 0, -j.audio)]
            area += j.audio * max(0.0, b - a)
    now = most = 0.0
    for at, _, change in sorted(steps):  # at the same moment, what finishes goes before what arrives
        if at > stop + EPS:
            break
        now += change
        most = max(most, now)
    return most, area / stop


def replay(plan: Plan, approach: str, minutes, policy: str):
    jobs = run_jobs(jobs_for(plan, approach, minutes), policy, plan.contention)
    since = None
    if approach == AT_STOP:
        ends = [b for _, b, _ in plan.windows[minutes]] + [0, 0] + [p.close for p in plan.phrases]
        since = dict(enumerate(ends))
    return {"wait": max(j.finish for j in jobs) - plan.stop,
            "speech": backlog(jobs, "speech", plan.stop, since), "speakers": backlog(jobs, "speakers", plan.stop, since)}


def busy_per_hour(plan: Plan, approach: str, minutes, policy: str) -> float:
    """Seconds needed to process one hour of audio when there's always work waiting. The speech model's one load is left out.
    Two at once: both lanes run until the shorter is done, then the longer goes on alone at full speed."""
    windows = plan.windows[minutes]
    find = sum(s for _, _, s in windows) + plan.load_speakers * len(windows)
    speak = {AT_STOP: lambda p: p.cut[minutes], BY_WINDOW: lambda p: p.live[minutes], STRAIGHT: lambda p: p.whole,
             TWICE: lambda p: p.whole + p.again[minutes]}[approach]
    speak = sum(map(speak, plan.phrases))
    if policy != TWO or approach == AT_STOP:
        total = find + speak
    else:
        c_find, c_speak = plan.contention
        both = min(find * c_find, speak * c_speak)
        total = both + (find - both / c_find) + (speak - both / c_speak)
    return total * 3600 / plan.stop


def limit(plan, approach, minutes, policy) -> float:
    """The slowdown at which an hour of audio takes an hour. Every processing second scales with it, so it's a division."""
    return 3600 / busy_per_hour(plan, approach, minutes, policy)


# ---------------------------------------------------------------- measured seconds

def line_fit(points):
    """Seconds = a + b x length, neither below 0, by least squares."""
    n, mx, my = len(points), statistics.fmean(x for x, _ in points), statistics.fmean(y for _, y in points)
    spread = sum((x - mx) ** 2 for x, _ in points)
    b = sum((x - mx) * (y - my) for x, y in points) / spread if spread else 0.0
    if b < 0 or n < 2:
        return my, 0.0
    if my - b * mx < 0:
        return 0.0, sum(x * y for x, y in points) / sum(x * x for x, _ in points)
    return my - b * mx, b


def contention_of(measured_s, alone_s, shared_s):
    """Alone seconds = (measured - shared) + shared / c. Solved for c."""
    left = alone_s - measured_s + shared_s
    return shared_s / left if left > 0 else math.inf


def overlap(a, b, c, d):
    return max(0.0, min(b, d) - max(a, c))


def measured_contention(both, alone_windows, alone_pieces):
    """((speakers, speech), (seconds shared by each)): how much slower each was while the other ran."""
    find = [(w["at"], w["at"] + window_s(w) + w["load_s"], alone_windows.get((w["startMs"], w["endMs"]))) for w in both["parts"]["speakers"]["windows"]]
    speak = [(c["at"], c["at"] + c["seconds"], alone_pieces.get((c["start"], c["end"]))) for c in both["parts"]["speech"]["chunks"]]
    out, shared = [], []
    for mine, other in ((find, speak), (speak, find)):
        span = other[0][0], other[-1][1]
        # Only chunks that were also timed alone: a run cut at turns has timed whole every phrase without a turn inside.
        known = [(y - x, alone, overlap(x, y, *span)) for x, y, alone in mine if alone is not None and overlap(x, y, *span)]
        if not known:
            return None, None
        out.append(contention_of(*(sum(k[i] for k in known) for i in range(3))))
        shared.append(sum(k[2] for k in known))
    return tuple(out), tuple(shared)


def window_s(w):
    return w["diarize_s"] + w["centroid_s"]


class Timings:
    """The finished runs of timing_runs.json, found by name."""

    def __init__(self, allow_loaded=False):
        from common import RESULTS, testset
        from timing import name_of
        self.meetings, self.allow_loaded, self.folder, self.name_of = testset(), allow_loaded, RESULTS / "timing", name_of
        self.items = runs_list(self.meetings)

    def result(self, item):
        """The newest usable result of one run, or None."""
        s, meeting, part = item["setting"], self.meetings[item["meeting"]], item["part"]
        for path in sorted(self.folder.glob(f"{self.name_of(s, meeting, part)}__[0-9]*.json"), reverse=True):
            run = json.loads(path.read_text())
            if self.allow_loaded or not run["loaded"]:
                return {**run, "file": path.name}
        return None

    def find(self, meeting, part, model=None, which=None, minutes=None):
        for item in self.items:
            if (item["meeting"], item["part"]) == (meeting, part) and model in (None, item["model"]) and which in (None, item["as"]) \
                    and minutes in (None, item["setting"]["window_min"]):
                found = self.result(item)
                if found:
                    return found
        return None


def runs_list(meetings):
    """timing_runs.json, each run with its whole setting."""
    from pipeline import expand
    out = []
    for item in json.loads((HERE / "timing_runs.json").read_text()):
        item = dict(item)
        which, part, minutes, note = item.pop("as", ""), item.pop("part"), item.pop("estimate_min"), item.pop("note", "")
        [s] = expand([{"model": "thai" if meetings[item["meeting"]]["language"] == "th" else "parakeet", **item}], meetings)
        out.append({"as": which, "part": part, "estimate_min": minutes, "note": note, "meeting": s["meeting"], "model": item.get("model"), "setting": s})
    return out


def measured_plan(timings, meeting, model, which, assign_s=0.1):
    """(Plan, notes) from the timing runs, or (None, what is missing)."""
    import speakers
    from common import js_round
    speech = timings.find(meeting, "speech", model, which)
    finders = {m: r for m in (10, 5) if (r := timings.find(meeting, "speakers", minutes=m))}
    if not speech or not finders:
        return None, [f"{meeting}, {model}, {which}: no usable {'speech run' if not speech else 'speaker run'}"]
    s, chunks = speech["setting"], speech["parts"]["speech"]["chunks"]
    alone = {(c["start"], c["end"]): c["seconds"] for c in chunks}
    notes = [f"measured in {speech['file']}"] + [f"speaker windows of {m} min measured in {r['file']}" for m, r in finders.items()]
    notes += [f"BUSY MACHINE, not a speed result: {r['file']}" for r in (speech, *finders.values()) if r["loaded"]]

    # The run with both at once is made at the recommended setting, on one meeting per language.
    both = next((b for item in timings.items if item["part"] == "both" and item["model"] == model and (b := timings.result(item))), None)
    contention, whole_s = None, dict(alone)
    if both:
        partner = timings.find(both["meeting"], "speech", model, "recommended")
        quiet = timings.find(both["meeting"], "speakers", minutes=both["setting"]["window_min"])
        if partner and quiet:
            same = {(c["start"], c["end"]): c["seconds"] for c in partner["parts"]["speech"]["chunks"]}
            contention, shared = measured_contention(
                both, {(w["startMs"], w["endMs"]): window_s(w) + w["load_s"] for w in quiet["parts"]["speakers"]["windows"]}, same)
        if contention:
            weak = "; SHORT, weak" if min(shared) < 60 else ""
            notes.append(f"contention from {both['file']}{' (BUSY MACHINE)' if both['loaded'] else ''}: speakers {contention[0]:.2f}x over {shared[0]:.0f} s shared, "
                         f"speech {contention[1]:.2f}x over {shared[1]:.0f} s{weak}")
            if max(contention) == math.inf:
                return None, [*notes, "contention can't be solved; the runs don't fit together"]
            if both["meeting"] == meeting and which == "recommended":
                # That run decoded every phrase whole. What it did while the speaker finder ran is brought back to alone.
                w = both["parts"]["speakers"]["windows"]
                span = w[0]["at"], w[-1]["at"] + window_s(w[-1]) + w[-1]["load_s"]
                for c in both["parts"]["speech"]["chunks"]:
                    o = overlap(c["at"], c["at"] + c["seconds"], *span)
                    whole_s.setdefault((c["start"], c["end"]), c["seconds"] - o + o / contention[1])
    fixed, per_s = line_fit([((b - a) / 16000, sec) for (a, b), sec in alone.items()])
    looked_up = {"timed": 0.0, "fitted": 0.0}

    def cost(a, b, known):
        got = known.get((a, b))
        sec = fixed + per_s * (b - a) / 16000 if got is None else got
        looked_up["fitted" if got is None else "timed"] += sec
        return sec

    def pieces(start, end, turns):
        ms = start * 20
        return [tuple(start * 320 + js_round((x - ms) * 16) for x in span) for span in speakers.cut_at_turns(ms, end * 20, turns)]

    turned, join = s["order"] == "turns", s["join_threshold"]
    joined = {m: [speakers.join_windows(r["parts"]["speakers"]["windows"][:k + 1], join)["turns"] for k in range(len(r["parts"]["speakers"]["windows"]))]
              for m, r in finders.items()} if turned else {}
    phrases, many = [], {m: 0 for m in finders}
    for start, end, _, close in speech["cut"]["phrases"]:
        whole = cost(start * 320, end * 320, whole_s)
        cut, live, again = ({m: whole for m in finders}, {m: whole for m in finders}, {m: 0.0 for m in finders}) if not turned else ({}, {}, {})
        for m, after in joined.items():
            k = next(i for i, w in enumerate(finders[m]["parts"]["speakers"]["windows"]) if end * 20 <= w["endMs"] or i == len(after) - 1)
            cut[m] = sum(cost(*p, alone) for p in pieces(start, end, after[-1]))
            now = pieces(start, end, after[k])
            live[m] = sum(cost(*p, alone) for p in now)
            again[m] = live[m] if len(now) > 1 else 0.0
            many[m] += len(now) > 1
        phrases.append(Phrase(start * 0.02, end * 0.02, close / 1000, whole, cut, live, again))
    total = sum(looked_up.values())
    notes.append(f"{100 * looked_up['timed'] / total:.0f}% of the decode seconds used were timed on that very piece; the rest are fitted: "
                 f"{fixed:.2f} s + {per_s:.3f} s per second of audio")
    if turned:
        notes.append("phrases with two or more speakers: " + ", ".join(f"{n} of {len(phrases)} with {m} min windows" for m, n in many.items()))
    retried = [c["again_s"] for c in chunks if "again_s" in c]
    if "retry" in s:
        notes.append(f"second decode for too little text: {len(retried)} of {len(chunks)} pieces, {sum(retried):.0f} of {sum(c['seconds'] for c in chunks):.0f} s; included")
    if any(c["retried"] for c in chunks):
        notes.append(f"decoded again with silence at Whisper's token limit: {sum(c['retried'] for c in chunks)} pieces; included")
    loads = [w["load_s"] for r in finders.values() for w in r["parts"]["speakers"]["windows"]]
    return Plan(f"{model}, {which}, {meeting}", speech["audio_s"], tuple(phrases),
                {m: tuple((w["startMs"] / 1000, w["endMs"] / 1000, window_s(w)) for w in r["parts"]["speakers"]["windows"]) for m, r in finders.items()},
                statistics.median(loads), speech["parts"]["speech"]["stages"]["load speech model"]["seconds"],
                statistics.median(r["parts"]["speakers"]["stages"]["join"]["seconds"] for r in finders.values()), assign_s,
                speech["cut"]["cut_s"], contention, turned and model == "whisper-small"), notes


# ---------------------------------------------------------------- tables

def clock(s):
    s = round(s)
    return f"{s // 3600}:{s % 3600 // 60:02}:{s % 60:02}" if s >= 3600 else f"{s // 60}:{s % 60:02}"


def table(head, rows):
    cells = [[str(c) for c in r] for r in (head, *rows)]
    wide = [max(len(r[k]) for r in cells) for k in range(len(head))]
    line = lambda r: "| " + " | ".join(c.ljust(w) for c, w in zip(r, wide)) + " |"
    print("\n".join([line(cells[0]), "|" + "|".join("-" * (w + 2) for w in wide) + "|", *map(line, cells[1:])]) + "\n")


def approaches(plan):
    return (BY_WINDOW, STRAIGHT, *([TWICE] if plan.twice else []))


def cases(plan):
    for m in sorted(plan.windows, reverse=True):
        yield AT_STOP, m, WINDOW_FIRST
    for approach in approaches(plan):
        for m in sorted(plan.windows, reverse=True):
            for policy in (WINDOW_FIRST, PHRASES_FIRST, *([TWO] if plan.contention else [])):
                yield approach, m, policy


def report(title, plans, slow, label, ratios=(1.0, 1.0)):
    """`plans`: [(name, Plan, notes)], each a recording of the same length."""
    print(f"## {title}\n\n{label}\n")
    out, done = [], []
    for name, plan, notes in plans:
        plan = plan.slowed(*ratios)
        done.append((name, plan))
        heard = sum(p.end - p.start for p in plan.phrases)
        print(f"**{name}**\n")
        for n in notes:
            print(f"- {n}")
        print(f"- {len(plan.phrases)} phrases, {heard / 60:.1f} of {plan.stop / 60:g} minutes ({100 * heard / plan.stop:.0f}%) go to the speech model, middle length {statistics.median(p.end - p.start for p in plan.phrases):.1f} s")
        print(f"- loads: speakers {plan.load_speakers:.1f} s for each window, speech {plan.load_speech:.1f} s once")
        if plan.contention is None:
            print("- no run with both at once, so no rows for two at once")
        print()

    length = done[0][1].stop
    last = max(m for _, p in done for m in p.windows) * 60
    stops = [length - last + 30 * k for k in range(1, int(last // 30) + 1) if length - last + 30 * k > 0]
    short = lambda a, p: "-" if a == AT_STOP else p.split(",")[0]
    print(f"Calculated wait after stop (min:s or h:min:s), average / longest, for a stop at any half minute of the last {last / 60:g} of {length / 60:g} minutes."
          "\n* = it can't keep up while recording, so the wait grows with the length of the recording\n")
    rows = []
    for name, plan in done:
        for a, m, p in cases(plan):
            if p == PHRASES_FIRST:  # one worker waits the same in either order, see check()
                continue
            top, busy, at = limit(plan, a, m, p), busy_per_hour(plan, a, m, p), {}
            for f in slow:
                waits = [replay(plan.slowed(f, f).stopped_at(x), a, m, p)["wait"] for x in stops]
                at[f] = {"average": statistics.fmean(waits), "longest": max(waits)}
            out.append({"settings": name, "approach": a, "window_min": m, "workers": short(a, p), "wait_s": {f"{f:g}": v for f, v in at.items()},
                        "busy_min_per_hour": busy / 60, "keeps_up_to": None if a == AT_STOP else top})
            rows.append([name, a, f"{m:g} min", short(a, p), *(f"{clock(at[f]['average'])} / {clock(at[f]['longest'])}{'*' if a != AT_STOP and f >= top else ''}" for f in slow),
                         "at stop" if a == AT_STOP else f"{top:.1f}x", f"{busy / 60:.1f}"])
    table(["Settings", "Approach", "Window", "Workers", *(f"{f:g}x" for f in slow), "Keeps up to", "Min per hour at 1x"], rows)

    print(f"Calculated backlog while recording {length / 60:g} minutes: seconds of audio that could be processed but isn't yet, largest / average\n")
    pair = lambda v: f"{v[0]:.0f} / {v[1]:.0f}"
    rows = []
    for name, plan in done:
        for a, m, p in cases(plan):
            got = [replay(plan.slowed(f, f), a, m, p) for f in slow]
            rows += [[name, a, f"{m:g} min", "-" if a == AT_STOP else p, kind, *(pair(g[key]) for g in got)] for kind, key in (("text", "speech"), ("speakers", "speakers"))]
    table(["Settings", "Approach", "Window", "Workers", "Waiting for", *(f"{f:g}x" for f in slow)], rows)
    return out


MODELS = ("whisper-small", "parakeet", "sensevoice", "thai")


def report_all(args, slow):
    from common import RESULTS
    timings, missing = Timings(args.allow_loaded), []
    # Trial output must never sit where a result would.
    folder = RESULTS / ("replay-loaded" if args.allow_loaded else "replay")
    folder.mkdir(parents=True, exist_ok=True)
    for model in [args.model] if args.model else MODELS:
        for meeting in dict.fromkeys(i["meeting"] for i in timings.items if i["model"] == model):
            plans = []
            for which in ("today", "recommended"):
                plan, notes = measured_plan(timings, meeting, model, which, args.assign)
                if plan is None:
                    missing += notes
                    continue
                if abs(plan.stop - 3600) > 1:
                    notes.append(f"the {plan.stop / 60:.1f} minutes are played over to fill 60")
                    plan = plan.lasting(3600)
                plans.append((which, plan, notes))
            if not plans:
                continue
            label = "Calculated from chunk seconds measured on the laptop." if not args.allow_loaded else "**TRIAL ON A BUSY MACHINE. NOT A RESULT.**"
            path = folder / f"{model}-{meeting}.md"
            with open(path, "w") as f, contextlib.redirect_stdout(f):
                rows = report(f"{model} on {meeting}", plans, slow, label, (args.speakers_ratio, args.speech_ratio))
            path.with_suffix(".json").write_text(json.dumps({"calculated": True, "rows": rows}))
            print(path.read_text())
    print("\n".join(f"MISSING: {m}" for m in missing))


def memory(args):
    timings, rows = Timings(args.allow_loaded), []
    for item in timings.items:
        r = timings.result(item)
        if r:
            stages = [f"{n} {v['peak_mb']}" for p in r["parts"].values() for n, v in p["stages"].items() if n in ("load speech model", "decode")]
            rows.append([r["meeting"], item["model"] or "-", item["as"] or "-", r["mode"], f"{r['setting']['window_min']:g} min" if r["mode"] != "speech" else "-",
                         r["peak_mb"], ", ".join(stages), r["peak_with_python_mb"]])
    print("Peak MB measured on the laptop, without what Python holds before a model is loaded. With both, the highest sum at one moment.\n")
    table(["Meeting", "Model", "Settings", "Running", "Window", "Peak MB", "Speech stages", "With Python"], rows)


# ---------------------------------------------------------------- made-up cases

def even_plan(stop, step, phrase_s, windows, again=(), **kw):
    """A phrase of `step` seconds back to back, each costing phrase_s; windows {minutes: seconds each}. `again`: {start: seconds}."""
    same = {m: phrase_s for m in windows}
    phrases = tuple(Phrase(a, a + step, a + step, phrase_s, same, same, {m: dict(again).get(a, 0) for m in windows}) for a in range(0, stop, step))
    return Plan("made up", stop, phrases, {m: tuple((a, min(a + m * 60, stop), s) for a in range(0, stop, int(m * 60))) for m, s in windows.items()}, **kw)


def check():
    bad = 0

    def same(what, got, want):
        nonlocal bad
        ok = all(abs(g - w) < 1e-6 for g, w in zip(got, want, strict=True))
        bad += not ok
        print(f"{'ok   ' if ok else 'WRONG'} {what}: {', '.join(f'{g:g}' for g in got)}{'' if ok else f'  want {want}'}")

    # 10 minutes, a 10 s phrase every 10 s costing 1 s, two 5 minute windows costing 60 s. Loads 2 s and 5 s, join 3, assign 1.
    a = even_plan(600, 10, 1, {5: 60}, load_speakers=2, load_speech=5, join_s=3, assign_s=1, contention=(1.5, 2))
    get = lambda p, *how: (lambda r: (r["wait"], *r["speech"], *r["speakers"]))(replay(p, *how))

    # At stop: 2 x (2 + 60) + 3 + 5 + 60 x 1 = 192. Audio piles up all the way: text to 600, average (10 + ... + 590) x 10 / 600 = 295;
    # speakers to 600, average 300 x 300 / 600 = 150.
    same("A at stop", get(a, AT_STOP, 5, WINDOW_FIRST), (192, 600, 295, 600, 150))
    # By window, one worker: window 1 runs 300-362, its 30 phrases to 392. Window 2 600-662, phrases to 692, join 695, assign 696.
    # Text: the 300 s arrive with the window and phrase k leaves at 362 + k: up to stop, 10 x sum(62 + k) / 600 = 10 x 2325 / 600
    # = 38.75; the largest is 300 again at stop. Speakers: 300 x 62 / 600 = 31.
    same("A by window, one, window first", get(a, BY_WINDOW, 5, WINDOW_FIRST), (96, 300, 38.75, 300, 31))
    same("A by window, one, phrases first", get(a, BY_WINDOW, 5, PHRASES_FIRST), (96, 300, 38.75, 300, 31))
    # Straight away, window first: the phrase that closes at 300 and those at 310-360 wait for the window. Window 1 runs 300-362,
    # then the 7 waiting go at 363 ... 369. Waits: 63, 54, 45, 36, 27, 18, 9 = 252 for 7; the other 52 before stop wait 1 s each.
    # Average 10 x (252 + 52) / 600 = 5.0667, largest 70. Stop: window 2 to 662, join 665, the last phrase 666, assign 667.
    same("A straight away, one, window first", get(a, STRAIGHT, 5, WINDOW_FIRST), (67, 70, 10 * 304 / 600, 300, 31))
    # Phrases first: the phrase at 300 goes first, then window 1 runs 301-363 and 310-360 wait (6): done 364 ... 369, waits
    # 54, 45, 36, 27, 18, 9 = 189; the other 53 wait 1 s. Average 10 x 242 / 600. Largest 60. Speakers 300 x 63 / 600.
    # The wait is the same: 600 + 1 + 62 + 3 + 1 = 667.
    same("A straight away, one, phrases first", get(a, STRAIGHT, 5, PHRASES_FIRST), (67, 60, 10 * 242 / 600, 300, 31.5))
    # Two at once, contention 1.5 and 2. From 300: each 10 s the phrase takes 2 s, and in them the window does 2 / 1.5; alone it does
    # 8 in the other 8. So 28/3 = 9.3333 of 62 per 10 s: 56 after 60 s, and 6 left at 360: 2 s shared do 4/3, then 14/3 alone, so it
    # ends at 366.6667. Same after stop, except that no phrase follows: 600-602 shared (4/3), then 60.6667 alone: 662.6667, join
    # 665.6667, assign 666.6667. Text: 7 phrases wait 2 s (300-360), 52 wait 1 s: 10 x 66 / 600 = 1.1. Speakers 300 x 66.6667 / 600.
    same("A straight away, two", get(a, STRAIGHT, 5, TWO), (66 + 2 / 3, 10, 1.1, 300, 300 * (66 + 2 / 3) / 600))

    # Twice: the phrases from 100 and from 400 hold two speakers, 4 s each to decode again. The first is out of the way by 373. The
    # second waits for window 2. One worker: 662, join 665, the last phrase 666, again 670, assign 671, whichever goes first.
    t = even_plan(600, 10, 1, {5: 60}, {100: 4, 400: 4}, load_speakers=2, load_speech=5, join_s=3, assign_s=1, contention=(1.5, 2))
    same("A twice, one", [replay(t, TWICE, 5, p)["wait"] for p in (WINDOW_FIRST, PHRASES_FIRST)], (71, 71))
    # Two: window 2 ends at 662.6667 as before. Then the join (3 s, 4.5 shared) and the second decode run together: that does 2.25 of
    # its 4 in those 4.5 s, then 1.75 alone: 668.9167, assign 669.9167.
    same("A twice, two", [replay(t, TWICE, 5, TWO)["wait"]], (69 + 11 / 12,))
    # 2 x 62 for speakers, 60 + 8 for speech, in 10 minutes: 192 x 6.
    same("A twice, seconds for an hour", [busy_per_hour(t, TWICE, 5, WINDOW_FIRST)], (1152,))

    # Can't keep up: an hour of 15 s phrases costing 8 s and windows of 300 s costing 200. Straight away with one worker
    # an hour needs 12 x 200 + 240 x 8 = 4320 s, so it stops keeping up at 3600 / 4320 = 0.8333.
    b = even_plan(3600, 15, 8, {5: 200})
    same("B seconds for an hour, limit", (busy_per_hour(b, STRAIGHT, 5, WINDOW_FIRST), limit(b, STRAIGHT, 5, WINDOW_FIRST)), (4320, 5 / 6))
    # The worker idles only until the first window: 15 s to the first phrase, then 7 s after each phrase up to 300. It did 19 x 8 = 152
    # by 300 and never idles again, so it ends at 300 + (4320 - 152) = 4468: 868 s after stop, in either order.
    same("B wait, window first and phrases first", [replay(b, STRAIGHT, 5, p)["wait"] for p in (WINDOW_FIRST, PHRASES_FIRST)], (868, 868))
    # By window: idle until 300, then 4320 s of work without a break: 300 + 4320 - 3600 = 1020.
    same("B wait, by window", [replay(b, BY_WINDOW, 5, p)["wait"] for p in (WINDOW_FIRST, PHRASES_FIRST)], (1020, 1020))
    # Two at once with no contention: speech 1920 s and speakers 2400 s an hour each fit, so the limit is 3600 / 2400 = 1.5.
    same("B limit, two without contention", [limit(replace(b, contention=(1, 1)), STRAIGHT, 5, TWO)], (1.5,))
    # Contention 1.5 and 2: speech would take 3840 shared, speakers 3600 shared. Both run for 3600, then speech has 1920 - 1800 = 120
    # left alone: 3720.
    same("B seconds for an hour, two", [busy_per_hour(replace(b, contention=(1.5, 2)), STRAIGHT, 5, TWO)], (3720,))

    # Stop in the middle: A stopped at 450. Window 2 is half, 30 s of work. Straight away, one: 450 + 2 + 30 + 1 + 3 + 1 = 487.
    same("A stopped at 450", [replay(a.stopped_at(450), STRAIGHT, 5, WINDOW_FIRST)["wait"]], (37,))
    # Played over to 15 minutes: three windows of 60 s, 90 phrases. At stop: 3 x 62 + 3 + 5 + 90 = 284.
    same("A played over to 900", [replay(a.lasting(900), AT_STOP, 5, WINDOW_FIRST)["wait"]], (284,))
    # A phrase over the edge belongs to the window its end is in: it waits for window 2 (600 + 60), not window 1.
    over = replace(a, phrases=(Phrase(295, 305, 305, 1, {5: 1}, {5: 1}, {5: 0}),), load_speakers=0, load_speech=0, join_s=0, assign_s=0)
    same("phrase over a window's edge", [replay(over, BY_WINDOW, 5, WINDOW_FIRST)["wait"]], (61,))

    # When the cutter lets go, cap 15 s, phrases joined over gaps of 1 s at most. 0-4 and 4.5-9 join; nothing starts by 10, so 10.
    # 12-20 and 20.4-30 would make 18 s: known at 12 + 15 = 27. The last waits for the gap: 31.
    from cutter import Phrase as Cut, merge
    from timing import closing_times
    def let_go(*spans):
        raw = [Cut(round(x * 50), round(y * 50), w) for x, y, w in spans]
        return [c / 1000 for c in closing_times(raw, merge(raw, 15, 1000), 15, 1000)]
    same("letting go, joined phrases", let_go((0, 4, "pause"), (4.5, 9, "pause"), (12, 20, "pause"), (20.4, 30, "pause")), (10, 27, 31))
    # The cap: cut back to 13.2 when 15 s were reached. What follows to 20 doesn't fit, so nothing more to wait for.
    same("letting go at the cap", let_go((0, 13.2, "cap"), (13.2, 20, "pause")), (15, 21))

    # Contention: 100 s measured, 60 of them shared; alone it takes 80, so the 60 shared did 40: 1.5x.
    same("contention", [contention_of(100, 80, 60)], (1.5,))
    # From a run. Speakers: one window 0-50 that takes 40 alone. Speech: 30 s and 10 s from 10, that take 20 and 8 alone. They share
    # 10-50. Speech: 40 shared, 28 alone: 40/28. Speakers: 40 of its 50 shared, the other 10 alone: 40/30.
    both = {"parts": {"speakers": {"windows": [{"at": 0, "startMs": 0, "endMs": 9, "diarize_s": 43, "centroid_s": 5, "load_s": 2}]},
                      "speech": {"chunks": [{"at": 10, "start": 0, "end": 1, "seconds": 30}, {"at": 40, "start": 1, "end": 2, "seconds": 10}]}}}
    same("contention from a run", measured_contention(both, {(0, 9): 40}, {(0, 1): 20, (1, 2): 8})[0], (40 / 30, 40 / 28))
    same("line fit", line_fit([(1, 3), (2, 5), (4, 9)]), (1, 2))

    # The limit against the replay itself: twelve hours at 3% under and over it. Under, the wait doesn't grow with the length.
    # Over, it grows by what doesn't fit.
    c = even_plan(3600, 15, 2, {10: 90, 5: 50, 3: 33}, {x: 3 for x in range(0, 3600, 60)}, load_speakers=1, load_speech=3, join_s=1, assign_s=0.1,
                  contention=(1.3, 1.6), twice=True)
    wrong = []
    for approach, m, policy in cases(c):
        if approach == AT_STOP:
            continue
        top = limit(c, approach, m, policy)
        wait = lambda f, hours: replay(c.slowed(f, f).repeated(hours), approach, m, policy)["wait"]
        under, over_it = wait(top * 0.97, 12) - wait(top * 0.97, 6), wait(top * 1.03, 12) - wait(top * 1.03, 6)
        if abs(under) > 1 or not 0.8 * 6 * 108 < over_it < 1.2 * 6 * 108:
            wrong.append((approach, m, policy, round(under), round(over_it)))
    bad += bool(wrong)
    print(f"{'WRONG' if wrong else 'ok   '} limit against 6 and 12 hour replays, 27 cases {wrong or ''}")

    # One worker is never idle while work waits, so the order can't change the wait. On uneven made-up recordings:
    off = 0
    for seed in range(200):
        r = random.Random(seed)
        p = made_up(r.choice(["pauses", "cap"]), seed, 1200).slowed(r.uniform(0.5, 12), r.uniform(0.5, 12)).stopped_at(r.uniform(700, 1200))
        for approach in approaches(p):
            one, other = (replay(p, approach, 5, x)["wait"] for x in (WINDOW_FIRST, PHRASES_FIRST))
            off += abs(one - other) > 1e-6
    bad += bool(off)
    print(f"{'WRONG' if off else 'ok   '} one worker waits the same in either order, 600 uneven cases")
    return bad


def made_up(kind, seed=1, stop=3600):
    """Invented phrases and invented speeds. For checks and for seeing the tables, never for results."""
    r, at, phrases = random.Random(seed), 0.0, []
    while at < stop - 1:
        end = min(stop, at + (r.uniform(13, 15) if kind == "cap" else min(15, 0.6 + r.expovariate(0.5))))
        whole = 0.4 + 0.1 * (end - at)
        two = {m: whole + 0.4 if r.random() < 0.2 else 0.0 for m in (10, 5)}
        cut = {m: max(whole, s) for m, s in two.items()}
        phrases.append(Phrase(at, end, min(stop, at + 15) if kind == "cap" else end, whole, cut, cut, two))
        at = end + (0 if kind == "cap" else r.uniform(0.3, 2))
    return Plan(f"MADE UP, phrases ended by {'the cap' if kind == 'cap' else 'pauses'}", stop, tuple(phrases),
                {m: tuple((a, min(a + m * 60, stop), 0.1 * (min(a + m * 60, stop) - a)) for a in range(0, stop, m * 60)) for m in (10, 5)},
                load_speakers=1, load_speech=3, join_s=0.2, assign_s=0.1, segment_s=1, contention=(1.3, 1.4), twice=True)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("what", choices=["check", "demo", "report", "memory"])
    ap.add_argument("model", nargs="?", choices=MODELS)
    ap.add_argument("--slow", default="1,2,4,6", help="slowdowns, comma separated")
    ap.add_argument("--speakers-ratio", type=float, default=1, help="phone seconds per laptop second, speaker finder")
    ap.add_argument("--speech-ratio", type=float, default=1, help="the same for the speech model")
    ap.add_argument("--assign", type=float, default=0.1, help="seconds to give the lines their speakers; an assumption")
    ap.add_argument("--allow-loaded", action="store_true", help="use timings taken on a busy machine; for trying the script only")
    args = ap.parse_args()
    slow = [float(f) for f in args.slow.split(",")]
    if args.what == "check":
        return 1 if check() else 0
    if args.what == "memory":
        return memory(args)
    if args.what == "demo":
        report("MADE UP", [(k, made_up(k), []) for k in ("pauses", "cap")], slow,
               "**MADE-UP SPEEDS AND PHRASES. This shows the tables work. It says nothing about any model.**")
        return 0
    return report_all(args, slow)


if __name__ == "__main__":
    sys.exit(main())
