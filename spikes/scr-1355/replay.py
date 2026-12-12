#!/usr/bin/env python3
"""SCR-1359: the wait after stop, worked out by replaying a recording against measured processing seconds.

  replay.py check                              made-up cases with answers worked out by hand
  replay.py demo                               the tables, filled with MADE-UP speeds
  replay.py report --model parakeet            the tables, from results/timing (made by timing_plan.sh)
  replay.py report --model parakeet --phrases results/runs/X.json --minutes 60   the same speeds on another phrase list
  replay.py memory                             peak memory of the timing runs, with the test harness's own part taken off

Everything this prints is CALCULATED. Only the seconds it starts from are measured.

Three approaches:
  today          all at stop: speaker windows, join, load the speech model, transcribe the pieces cut at turns.
  by window      a speaker window runs once its audio has passed. Its phrases wait for it, then are transcribed cut at turns.
  straight away  a phrase is transcribed whole once it closes. Speaker windows run alongside. Join and assignment at the end.

Rules of the replay:
  - A job that has started runs to its end (sherpa-onnx can't stop a speaker window, the app stops between phrases).
  - One worker: jobs take turns. "window first" and "phrases first" say which goes first when both wait. Within a kind, oldest first.
  - Two at once: one lane for speakers and one for speech. While both are busy each is slower by its measured contention.
  - A phrase ended by a pause closes at its end. One ended by the cap closes when the cap is reached, up to 2 s after its end,
    because the app then looks back for the quietest point. A phrase belongs to the window its last moment is in.
  - The speaker models are loaded again for every window, as the app does. The speech model is loaded once: at stop today,
    at the start of the recording in the other two.
  - Slowdown multiplies every second of processing, loads included. --speakers-ratio and --speech-ratio multiply one kind.
  - Not in it: reading the compressed file, the recorder's own load, heat, and pauses for heat or battery.
"""
import argparse, json, math, random, statistics, sys
from collections import deque
from dataclasses import dataclass, replace
from pathlib import Path

EPS = 1e-9
TODAY, BY_WINDOW, STRAIGHT = "today", "by window", "straight away"
WINDOW_FIRST, PHRASES_FIRST, TWO = "one, window first", "one, phrases first", "two at once"


# ---------------------------------------------------------------- what goes in

@dataclass(frozen=True)
class Phrase:
    start: float
    end: float
    close: float  # when the cutter hands it over
    cut_s: float  # processing seconds when cut at speaker turns
    whole_s: float  # processing seconds in one piece


@dataclass(frozen=True)
class Plan:
    """One recording and the processing seconds of each of its chunks, at slowdown 1."""
    name: str
    stop: float
    phrases: tuple
    windows: dict  # {minutes: ((start, end, processing seconds), ...)}
    load_speakers: float = 0.0  # for each window
    load_speech: float = 0.0
    join_s: float = 0.0
    assign_s: float = 0.0
    segment_s: float = 0.0  # cutting the whole recording into phrases, at stop today; spread over the recording otherwise
    contention: tuple | None = None  # (speakers, speech): how many times slower each is while the other runs

    def slowed(self, speakers: float, speech: float):
        return replace(
            self, phrases=tuple(replace(p, cut_s=p.cut_s * speech, whole_s=p.whole_s * speech) for p in self.phrases),
            windows={m: tuple((a, b, s * speakers) for a, b, s in w) for m, w in self.windows.items()},
            load_speakers=self.load_speakers * speakers, join_s=self.join_s * speakers,
            load_speech=self.load_speech * speech, assign_s=self.assign_s * speech, segment_s=self.segment_s * speech)

    def stopped_at(self, stop: float):
        """The same recording stopped earlier. A chunk cut short costs its share of seconds by length."""
        def part(a, b):
            return (min(b, stop) - a) / (b - a)
        return replace(
            self, stop=stop, segment_s=self.segment_s * stop / self.stop,
            phrases=tuple(replace(p, end=min(p.end, stop), close=min(p.close, stop), cut_s=p.cut_s * part(p.start, p.end),
                                  whole_s=p.whole_s * part(p.start, p.end)) for p in self.phrases if p.start < stop - EPS),
            windows={m: tuple((a, min(b, stop), s * part(a, b)) for a, b, s in w if a < stop - EPS) for m, w in self.windows.items()})

    def repeated(self, times: int):
        """The recording played `times` times over. Only right when its length is a whole number of windows."""
        at = [k * self.stop for k in range(times)]
        return replace(
            self, stop=self.stop * times, segment_s=self.segment_s * times,
            phrases=tuple(replace(p, start=p.start + t, end=p.end + t, close=p.close + t) for t in at for p in self.phrases),
            windows={m: tuple((a + t, b + t, s) for t in at for a, b, s in w) for m, w in self.windows.items()})


# ---------------------------------------------------------------- the replay

@dataclass
class Job:
    kind: str  # speakers | speech
    work: float  # processing seconds with nothing else running
    ready: float  # its audio is there
    after: tuple = ()  # jobs (by number) that must be done first
    audio: float = 0.0  # seconds of audio in it, for the backlog; 0 for loads, the join and the assignment
    start: float = math.nan
    finish: float = math.nan


def run_jobs(jobs, policy, contention=None):
    """Fills in start and finish. Time moves from one event to the next: a job ends, or a waiting job's audio is there.
    Each kind is a queue in the order listed, which is the order its audio arrives in."""
    two = policy == TWO
    if two and contention is None:
        raise ValueError("two at once needs the measured contention")
    slower = dict(zip(("speakers", "speech"), contention or (1, 1)))
    first = "speech" if policy == PHRASES_FIRST else "speakers"
    queues = {kind: deque(i for i, j in enumerate(jobs) if j.kind == kind) for kind in ("speakers", "speech")}
    done, running, now = set(), {}, 0.0  # running: {lane: [job number, work left]}
    while running or any(queues.values()):
        for lane in ("speakers", "speech") if two else ("any",):
            if lane in running:
                continue
            heads = [q[0] for kind, q in queues.items() if q and (not two or kind == lane)]
            can = [i for i in heads if jobs[i].ready <= now + EPS and done.issuperset(jobs[i].after)]
            if can:
                i = min(can, key=lambda k: not two and jobs[k].kind != first)
                queues[jobs[i].kind].popleft()
                jobs[i].start = now
                running[lane] = [i, jobs[i].work]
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

    def add(*args, **kw):
        jobs.append(Job(*args, **kw))
        return len(jobs) - 1

    if approach == TODAY:
        # One long chain, so the policy makes no difference.
        last = ()
        for a, b, s in windows:
            last = (add("speakers", plan.load_speakers + s, plan.stop, last, b - a),)
        last = (add("speakers", plan.join_s, plan.stop, last),)
        last = (add("speech", plan.load_speech + plan.segment_s, plan.stop, last),)
        for p in plan.phrases:
            last = (add("speech", p.cut_s, plan.stop, last, p.end - p.start),)
        return jobs

    loaded = add("speech", plan.load_speech, 0.0)
    found = [add("speakers", plan.load_speakers + s, b, (), b - a) for a, b, s in windows]
    said = []
    for p in plan.phrases:
        if approach == BY_WINDOW:
            k = next(i for i, (_, b, _) in enumerate(windows) if p.end <= b + EPS)
            said.append(add("speech", p.cut_s, max(p.close, windows[k][1]), (loaded, found[k]), p.end - p.start))
        else:
            said.append(add("speech", p.whole_s, p.close, (loaded,), p.end - p.start))
    joined = add("speakers", plan.join_s, plan.stop, tuple(found))
    add("speech", plan.assign_s, plan.stop, (joined, *said))
    return jobs


def backlog(jobs, kind, stop, since=None):
    """(largest, average) seconds of audio that could be processed but isn't yet, from 0 to stop. `since` replaces each job's
    ready time: today's jobs only start at stop, but their audio is there long before."""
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
    if approach == TODAY:
        ends = [b for _, b, _ in plan.windows[minutes]] + [0, 0] + [p.close for p in plan.phrases]
        since = dict(enumerate(ends))
    return {"wait": max(j.finish for j in jobs) - plan.stop,
            "speech": backlog(jobs, "speech", plan.stop, since), "speakers": backlog(jobs, "speakers", plan.stop, since)}


def busy_per_hour(plan: Plan, approach: str, minutes, policy: str) -> float:
    """Seconds needed to process one hour of audio when there's always work waiting. The speech model's one load is left out.
    Two at once: both lanes run until the shorter is done, then the longer goes on alone at full speed."""
    windows = plan.windows[minutes]
    find = sum(s for _, _, s in windows) + plan.load_speakers * len(windows)
    speak = sum(p.whole_s if approach == STRAIGHT else p.cut_s for p in plan.phrases)
    if policy != TWO or approach == TODAY:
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

def closes(start, end, following, cap_s):
    """When the cutter let go of a phrase whose reason isn't known: the next starts at its end and it's near the cap."""
    at_cap = following is not None and abs(following - end) < 0.001 and end - start >= cap_s - 2.05
    return max(end, start + cap_s) if at_cap else end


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


def timing_files(folder, meeting, allow_loaded):
    found, left_out = [], []
    for path in sorted(Path(folder).glob(f"{meeting}__*.json")):
        run = json.loads(path.read_text())
        parts = run["parts"].values()
        peak = max([c["load1"] for p in parts for c in p.get("chunks", [])] + [s["load"][0] for p in parts for s in p["stages"].values()])
        # A quiet machine shows the run's own threads: 4, or 6 with both. timing.py only looks before the start.
        run["busy"] = run["loaded"] or peak > (8 if run["mode"] == "both" else 6)
        run["file"], run["peak_load"] = path.name, peak
        (found if allow_loaded or not run["busy"] else left_out).append(run)
    return found, left_out


def contention_of(measured_s, alone_s, shared_s):
    """Alone seconds = (measured - shared) + shared / c. Solved for c."""
    left = alone_s - measured_s + shared_s
    return shared_s / left if left > 0 else math.inf


def laid_out(begin, parts):
    """[(begin, end, alone)] of chunks run one after the other; parts: (measured, alone)."""
    out = []
    for measured, alone in parts:
        out.append((begin, begin + measured, alone))
        begin += measured
    return out


def measured_contention(both, alone_windows, alone_pieces):
    """How much slower each lane was while the other ran. timing.py doesn't save start times, so both processes are taken to
    start together and to work without gaps."""
    a, b = both["parts"]["speakers"], both["parts"]["speech"]
    before = lambda part, names: sum(part["stages"][n]["seconds"] for n in names)
    find = laid_out(before(a, ["read audio", "load speaker models"]),
                    [(w["diarize_s"] + w["centroid_s"], alone_windows.get((w["startMs"], w["endMs"]))) for w in a["windows"]])
    speak = laid_out(before(b, ["read audio", "cut", "load speech model"]),
                     [(c["seconds"], alone_pieces.get((c["start"], c["end"]))) for c in b["chunks"]])
    out, shared = [], []
    for mine, other in ((find, speak), (speak, find)):
        lo, hi = other[0][0], other[-1][1]
        # Only chunks that were also timed alone: most phrases have no turn inside, so the runs cut at turns have them too.
        known = [(y - x, alone, min(y, hi) - max(x, lo)) for x, y, alone in mine if alone is not None and min(y, hi) > max(x, lo)]
        if not known:
            return None, None
        out.append(contention_of(*(sum(k[i] for k in known) for i in range(3))))
        shared.append(sum(k[2] for k in known))
    return tuple(out), tuple(shared)


def measured_plan(args):
    """(Plan, notes) for one model from the timing files."""
    runs, left_out = timing_files(args.timing, args.meeting, args.allow_loaded)
    notes = [f"left out, the machine was busy: {r['file']} (load {r['load_before'][0]} before, {r['peak_load']} at most)" for r in left_out]
    runs = [r for r in runs if f"cap{args.cap:g}-p{args.pause}-" in r["file"]]
    alone = [r for r in runs if r["mode"] == "alone"]
    mine = [r for r in alone if r["setting"]["model"] == args.model]
    turned = [r for r in mine if r["setting"]["order"] == "turns"]
    if not turned:
        sys.exit("\n".join([*notes, f"no usable run of {args.meeting} with {args.model} cut at turns in {args.timing}; run timing_plan.sh"]))
    notes += [f"BUSY MACHINE, not a speed result: {r['file']}" for r in runs if r["busy"]]
    notes += [f"measured in: {r['file']}" for r in runs if not r["busy"] and (r in alone or r["setting"]["model"] == args.model)]

    # The speaker finder doesn't depend on the speech model, so every run alone counts. The middle value per window.
    sizes: dict = {}
    for r in alone:
        for w in r["parts"]["alone"]["windows"]:
            sizes.setdefault(r["setting"]["window_min"], {}).setdefault((w["startMs"], w["endMs"]), []).append(w["diarize_s"] + w["centroid_s"])
    sizes = {m: {k: statistics.median(v) for k, v in sorted(w.items())} for m, w in sizes.items()}
    stage = lambda some, name: statistics.median(r["parts"]["alone"]["stages"][name]["seconds"] for r in some)
    run = turned[-1]
    part = run["parts"]["alone"]
    pieces = {(c["start"], c["end"]): c["seconds"] for c in part["chunks"]}
    for r in mine:
        pieces = {**{(c["start"], c["end"]): c["seconds"] for c in r["parts"]["alone"]["chunks"]}, **pieces}
    fixed, per_s = line_fit([((b - a) / 16000, s) for (a, b), s in pieces.items()])

    spans = part["phrase_ends_ms"]
    phrases, chunks, k, guessed = [], part["chunks"], 0, 0
    for n, (a, b) in enumerate(spans):
        inside = []
        while k < len(chunks) and chunks[k]["start"] < b * 16:
            inside.append(chunks[k]["seconds"])
            k += 1
        whole = pieces.get((a * 16, b * 16))
        if whole is None:
            # Not timed in one piece: its pieces, less the fixed cost of each piece after the first.
            whole, guessed = max(max(inside), sum(inside) - fixed * (len(inside) - 1)), guessed + 1
        close = closes(a / 1000, b / 1000, spans[n + 1][0] / 1000 if n + 1 < len(spans) else None, run["setting"]["cap_s"])
        phrases.append(Phrase(a / 1000, b / 1000, min(close, run["audio_s"]), sum(inside), whole))
    if k != len(chunks):
        raise RuntimeError("pieces and phrases don't match")
    notes.append(f"{guessed} of {len(phrases)} phrases were only timed in pieces; their time in one piece is calculated")

    contention = tuple(args.contention) if args.contention else None
    if contention:
        notes.append(f"contention given on the command line: {contention}")
    for both in [r for r in runs if r["mode"] == "both" and r["setting"]["model"] == args.model][-1:]:
        if contention is None:
            contention, shared = measured_contention(both, {k: v for w in sizes.values() for k, v in w.items()}, pieces)
            if contention:
                notes.append(f"contention, from {both['file']}: speakers {contention[0]:.2f}x over {shared[0]:.0f} s shared, "
                             f"speech {contention[1]:.2f}x over {shared[1]:.0f} s shared{'; SHORT, weak' if min(shared) < 60 else ''}")
                if max(contention) == math.inf:
                    sys.exit("contention can't be solved; the runs don't fit together")
    plan = Plan(f"{args.model} on {args.meeting}", run["audio_s"], tuple(phrases),
                {m: tuple((a / 1000, b / 1000, s) for (a, b), s in w.items()) for m, w in sizes.items()},
                stage(alone, "load speaker models"), stage(mine, "load speech model"), stage(alone, "join"),
                args.assign, stage(mine, "cut"), contention)
    if args.phrases:
        plan = other_phrases(plan, args.phrases, args.minutes * 60, args.cap, fixed, per_s)
        notes.append(f"phrases from {args.phrases}, repeated or cut to {args.minutes:g} minutes; each costs "
                     f"{fixed:.2f} s + {per_s:.3f} s per second, fitted on {len(pieces)} timed pieces; windows cost their average")
        timed = [(b - a) / 16000 for a, b in pieces]
        far = sum(not min(timed) <= p.end - p.start <= max(timed) for p in plan.phrases)
        notes.append(f"timed pieces: middle length {statistics.median(timed):.1f} s; these phrases: {statistics.median(p.end - p.start for p in plan.phrases):.1f} s"
                     f"; {far} phrases are outside the timed lengths")
    return plan, notes


def other_phrases(plan, path, length, cap_s, fixed, per_s):
    """Another recording's phrases at this plan's speeds. `path`: a runs file, or a JSON list of [start, end] or
    [start, end, why] in seconds."""
    data = json.loads(Path(path).read_text())
    listed, turns = (data["phrases"], [tuple(t) for t in data["turns"]]) if isinstance(data, dict) else (data, [])
    one = []
    for n, (a, b, *why) in enumerate(listed):
        following = listed[n + 1][0] if n + 1 < len(listed) else None
        close = (max(b, a + cap_s) if why[0] == "cap" else b) if why else closes(a, b, following, cap_s)
        spans = [(a * 1000, b * 1000)]
        if turns:
            from speakers import cut_at_turns
            spans = cut_at_turns(a * 1000, b * 1000, turns)
        one.append(Phrase(a, b, close, sum(fixed + per_s * (y - x) / 1000 for x, y in spans), fixed + per_s * (b - a)))
    lasts = math.ceil(max(p.close for p in one))
    phrases = [replace(p, start=p.start + t, end=p.end + t, close=p.close + t) for t in range(0, math.ceil(length), lasts) for p in one]
    windows = {}
    for m, w in plan.windows.items():
        rate = sum(s for _, _, s in w) / sum(b - a for a, b, _ in w)
        edges = [(a, a + m * 60) for a in range(0, math.ceil(length), int(m * 60))]
        windows[m] = tuple((a, b, rate * (b - a)) for a, b in edges)
    longer = replace(plan, name=f"{plan.name}'s speeds, phrases of {Path(path).stem}", stop=max(b for w in windows.values() for _, b, _ in w),
                     phrases=tuple(phrases), windows=windows)
    return replace(longer.stopped_at(length), segment_s=plan.segment_s * length / plan.stop)


# ---------------------------------------------------------------- tables

def clock(s):
    s = round(s)
    return f"{s // 3600}:{s % 3600 // 60:02}:{s % 60:02}" if s >= 3600 else f"{s // 60}:{s % 60:02}"


def table(head, rows):
    cells = [[str(c) for c in r] for r in (head, *rows)]
    wide = [max(len(r[k]) for r in cells) for k in range(len(head))]
    line = lambda r: "| " + " | ".join(c.ljust(w) for c, w in zip(r, wide)) + " |"
    print("\n".join([line(cells[0]), "|" + "|".join("-" * (w + 2) for w in wide) + "|", *map(line, cells[1:])]) + "\n")


def cases(plan):
    for m in sorted(plan.windows, reverse=True):
        yield TODAY, m, WINDOW_FIRST
    for approach in (BY_WINDOW, STRAIGHT):
        for m in sorted(plan.windows, reverse=True):
            for policy in (WINDOW_FIRST, PHRASES_FIRST, *([TWO] if plan.contention else [])):
                yield approach, m, policy


def report(plan, slow, label, speakers_ratio=1.0, speech_ratio=1.0, notes=()):
    base = plan.slowed(speakers_ratio, speech_ratio)
    length = base.stop
    ended = sum(p.close > p.end for p in base.phrases)
    print(f"## {plan.name}, {length / 60:g} minutes\n\n{label}\n")
    for n in notes:
        print(f"- {n}")
    print(f"- {len(base.phrases)} phrases ({ended} ended by the cap), {sum(p.end - p.start for p in base.phrases) / 60:.1f} minutes of them")
    print(f"- loads: speakers {base.load_speakers:.1f} s for each window, speech {base.load_speech:.1f} s once")
    if base.contention is None:
        print("- no run with both at once, so no rows for two at once")
    print()
    rows, out = [], []
    for approach, m, policy in cases(base):
        got = {f: replay(base.slowed(f, f), approach, m, policy) for f in slow}
        top = limit(base, approach, m, policy)
        out.append({"approach": approach, "window_min": m, "workers": policy, "busy_per_hour_s": busy_per_hour(base, approach, m, policy),
                    "limit": top, "at": {str(f): g for f, g in got.items()}})
        rows.append((approach, m, policy, got, top))
    who = lambda a, p: "at stop" if a == TODAY else p
    print("Wait after stop, calculated (min:s, or h:min:s). * = it can't keep up while recording\n")
    table(["Approach", "Window", "Workers", *(f"{f:g}x" for f in slow), "Keeps up to"],
          [[a, f"{m:g} min", who(a, p), *(clock(got[f]["wait"]) + ("*" if a != TODAY and f >= top else "") for f in slow),
            "all at stop" if a == TODAY else f"{top:.2f}x"] for a, m, p, got, top in rows])

    # 60 minutes is a whole number of windows, so stopping there leaves a full window to do: the worst moment to stop.
    last = max(base.windows) * 60
    stops = [length - last + 30 * k for k in range(1, int(last // 30) + 1) if length - last + 30 * k > 0]
    some = [r for r in rows if r[2] != PHRASES_FIRST]  # one worker waits the same in either order, see check()
    print(f"The same wait when stop comes at any half minute of the last {last / 60:g}: average / longest\n")
    spread = {}
    for a, m, p, *_ in some:
        for f in slow:
            waits = [replay(base.slowed(f, f).stopped_at(s), a, m, p)["wait"] for s in stops]
            spread[a, m, p, f] = (statistics.fmean(waits), max(waits))
    for o in out:
        key = (o["approach"], o["window_min"], o["workers"])
        if (*key, slow[0]) in spread:
            o["stops"] = {str(f): spread[*key, f] for f in slow}
    table(["Approach", "Window", "Workers", *(f"{f:g}x" for f in slow)],
          [[a, f"{m:g} min", "at stop" if a == TODAY else p.split(",")[0], *(" / ".join(map(clock, spread[a, m, p, f])) for f in slow)]
           for a, m, p, *_ in some])

    print("Backlog while recording: seconds of audio that could be processed but isn't yet, largest / average\n")
    pair = lambda v: f"{v[0]:.0f} / {v[1]:.0f}"
    table(["Approach", "Window", "Workers", "Waiting for", *(f"{f:g}x" for f in slow)],
          [[a, f"{m:g} min", who(a, p), kind, *(pair(got[f][key]) for f in slow)]
           for a, m, p, got, _ in rows for kind, key in (("text", "speech"), ("speakers", "speakers"))])

    print("Processing seconds for one hour of audio at 1x. Over 3600 it can't keep up\n")
    table(["Approach", "Window", "Workers", "Seconds", "Reaches 3600 at"],
          [[a, f"{m:g} min", "at stop" if a == TODAY else p.split(",")[0], f"{busy_per_hour(base, a, m, p):.0f}", f"{top:.2f}x"]
           for a, m, p, _, top in some])
    return out


def memory(args):
    """The harness holds Python, its libraries and the whole recording as floats; the phone holds one window. "Read audio" is
    the stage with only those, so its peak comes off the others."""
    runs, _ = timing_files(args.timing, args.meeting or "*", True)
    rows = []
    for r in runs:
        total = 0
        for name, part in r["parts"].items():
            own = part["stages"]["read audio"]["peak_mb"]
            net = {k: v["peak_mb"] - own for k, v in part["stages"].items() if k not in ("read audio", "cut", "join")}
            total = total + max(net.values()) if r["mode"] == "both" else max(net.values())
            rows.append([r["meeting"], r["setting"]["model"], f"{r['setting']['window_min']:g}", r["mode"], name, own,
                         *(net.get(k, "") for k in ("load speaker models", "find speakers", "load speech model", "decode")), "", ""])
        rows[-1][-2:] = [r["peak_mb"], total]
    print("Peak MB. The stages have the harness's own part taken off (calculated); with both, the last column adds the two peaks,"
          "\nwhich need not fall at the same moment, so it's an upper bound. One window of samples on the phone is 38 MB at 10 minutes.\n")
    table(["Meeting", "Model", "Window", "Mode", "Process", "Harness", "Load spk", "Find spk", "Load speech", "Decode", "Measured total", "Without harness"], rows)


# ---------------------------------------------------------------- made-up cases

def even_plan(stop, step, phrase_s, windows, **kw):
    """A phrase of `step` seconds back to back, each costing phrase_s; windows {minutes: seconds each}."""
    phrases = tuple(Phrase(a, a + step, a + step, phrase_s, phrase_s) for a in range(0, stop, step))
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

    # Today: 2 x (2 + 60) + 3 + 5 + 60 x 1 = 192. Audio piles up all the way: text to 600, average (10 + ... + 590) x 10 / 600 = 295;
    # speakers to 600, average 300 x 300 / 600 = 150.
    same("A today", get(a, TODAY, 5, WINDOW_FIRST), (192, 600, 295, 600, 150))
    # By window, one worker: window 1 runs 300-362, its 30 phrases to 392. Window 2 600-662, phrases to 692, join 695, assign 696.
    # Text: the 300 s arrive with the window and phrase k leaves at 362 + k: up to stop, 10 x sum(62 + k) / 600 = 10 x 2325 / 600
    # = 38.75; the largest is 300 again at stop. Speakers: 300 x 62 / 600 = 31.
    same("A by window, one, window first", get(a, BY_WINDOW, 5, WINDOW_FIRST), (96, 300, 38.75, 300, 31))
    same("A by window, one, phrases first", get(a, BY_WINDOW, 5, PHRASES_FIRST), (96, 300, 38.75, 300, 31))
    # Straight away, window first: the phrase that closes at 300 and those at 310-360 wait for the window. Window 1 runs 300-362,
    # then the 7 waiting go at 363 ... 369. Waits: 63, 54, 45, 36, 27, 18, 9 = 252 for 7; the other 52 before stop wait 1 s each.
    # Average 10 x (252 + 52) / 600 = 5.0667, largest 70. Stop: window 2 to 662, the last phrase 663, join 666, assign 667.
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

    # Can't keep up: the same recording with nothing but 15 s phrases and windows of 300 s costing 200. Straight away with one worker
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
    # The cap: 13.2 s long and the next starts at its end, so it closed at 15 s. With a gap after it, it closed at its end.
    same("closing time", [closes(100, 113.2, 113.2, 15), closes(100, 113.2, 114, 15), closes(100, 104, 104, 15)], (115, 113.2, 104))
    # A phrase over the edge belongs to the window its end is in: it waits for window 2 (600 + 60), not window 1.
    over = replace(a, phrases=(Phrase(295, 305, 305, 1, 1),), load_speakers=0, load_speech=0, join_s=0, assign_s=0)
    same("phrase over a window's edge", [replay(over, BY_WINDOW, 5, WINDOW_FIRST)["wait"]], (61,))
    # Contention: 100 s measured, 60 of them shared; alone it takes 80, so the 60 shared did 40: 1.5x.
    same("contention", [contention_of(100, 80, 60)], (1.5,))
    # From files. Speakers: load 10, then a window of 50 that takes 40 alone. Speech: load 5, cut 5, then 30 s and 10 s that take 20
    # and 8 alone. They share 10-50. Speech: 40 shared, 28 alone: 40/28. Speakers: 40 of its 50 shared, the rest 10 alone: 40/30.
    stages = lambda **s: {k.replace("_", " "): {"seconds": v} for k, v in {"read_audio": 0, **s}.items()}
    both = {"parts": {"speakers": {"stages": stages(load_speaker_models=10), "windows": [{"startMs": 0, "endMs": 9, "diarize_s": 45, "centroid_s": 5}]},
                      "speech": {"stages": stages(cut=5, load_speech_model=5), "chunks": [{"start": 0, "end": 1, "seconds": 30}, {"start": 1, "end": 2, "seconds": 10}]}}}
    same("contention from a run", measured_contention(both, {(0, 9): 40}, {(0, 1): 20, (1, 2): 8})[0], (40 / 30, 40 / 28))
    same("line fit", line_fit([(1, 3), (2, 5), (4, 9)]), (1, 2))

    # The limit against the replay itself: twelve hours at 3% under and over it. Under, the wait doesn't grow with the length.
    # Over, it grows by what doesn't fit.
    c = even_plan(3600, 15, 2, {10: 90, 5: 50, 3: 33}, load_speakers=1, load_speech=3, join_s=1, assign_s=0.1, contention=(1.3, 1.6))
    wrong = []
    for approach, m, policy in cases(c):
        if approach == TODAY:
            continue
        top = limit(c, approach, m, policy)
        wait = lambda f, hours: replay(c.slowed(f, f).repeated(hours), approach, m, policy)["wait"]
        under, over_it = wait(top * 0.97, 12) - wait(top * 0.97, 6), wait(top * 1.03, 12) - wait(top * 1.03, 6)
        if abs(under) > 1 or not 0.8 * 6 * 108 < over_it < 1.2 * 6 * 108:
            wrong.append((approach, m, policy, round(under), round(over_it)))
    bad += bool(wrong)
    print(f"{'WRONG' if wrong else 'ok   '} limit against 6 and 12 hour replays, 18 cases {wrong or ''}")

    # One worker is never idle while work waits, so the order can't change the wait. On uneven made-up recordings:
    off = 0
    for seed in range(200):
        r = random.Random(seed)
        p = made_up(r.choice(["pauses", "cap"]), seed, 1200).slowed(r.uniform(0.5, 12), r.uniform(0.5, 12)).stopped_at(r.uniform(700, 1200))
        for approach in (BY_WINDOW, STRAIGHT):
            one, other = (replay(p, approach, 5, x)["wait"] for x in (WINDOW_FIRST, PHRASES_FIRST))
            off += abs(one - other) > 1e-6
    bad += bool(off)
    print(f"{'WRONG' if off else 'ok   '} one worker waits the same in either order, 400 uneven cases")
    return bad


def made_up(kind, seed=1, stop=3600):
    """Invented phrases and invented speeds. For checks and for seeing the tables, never for results."""
    r, at, spans = random.Random(seed), 0.0, []
    while at < stop - 1:
        long = r.uniform(13, 15) if kind == "cap" else min(15, 0.6 + r.expovariate(0.5))
        end = min(stop, at + long)
        spans.append((at, end, min(stop, at + 15) if kind == "cap" else end))
        at = end + (0 if kind == "cap" else r.uniform(0.3, 2))
    return Plan(f"MADE UP, phrases ended by {'the cap' if kind == 'cap' else 'pauses'}", stop,
                tuple(Phrase(a, b, c, 0.44 + 0.1 * (b - a), 0.4 + 0.1 * (b - a)) for a, b, c in spans),
                {m: tuple((a, min(a + m * 60, stop), 0.1 * (min(a + m * 60, stop) - a)) for a in range(0, stop, m * 60)) for m in (10, 5, 3)},
                load_speakers=1, load_speech=3, join_s=0.2, assign_s=0.1, segment_s=1, contention=(1.3, 1.4))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("what", choices=["check", "demo", "report", "memory"])
    ap.add_argument("--timing", default=Path.home() / "_REPOS/scr-1355-run/results/timing", type=Path)
    ap.add_argument("--meeting", help="default: set60; for memory, all")
    ap.add_argument("--model")
    ap.add_argument("--cap", type=float, default=15)
    ap.add_argument("--pause", type=int, default=300)
    ap.add_argument("--phrases", help="a results/runs file, or a JSON list of [start, end(, why)] in seconds")
    ap.add_argument("--minutes", type=float, default=60, help="with --phrases: repeat or cut them to this length")
    ap.add_argument("--slow", default="1,2,4,6", help="slowdowns, comma separated")
    ap.add_argument("--speakers-ratio", type=float, default=1, help="phone seconds per laptop second, speaker finder")
    ap.add_argument("--speech-ratio", type=float, default=1, help="the same for the speech model")
    ap.add_argument("--contention", type=float, nargs=2, metavar=("SPEAKERS", "SPEECH"), help="in place of the measured one")
    ap.add_argument("--assign", type=float, default=0.1, help="seconds to give the lines their speakers; an assumption")
    ap.add_argument("--allow-loaded", action="store_true", help="use timings taken on a busy machine; for trying the script only")
    ap.add_argument("--out", type=Path, help="also write the rows as JSON")
    args = ap.parse_args()
    slow = [float(f) for f in args.slow.split(",")]
    if args.what == "check":
        return 1 if check() else 0
    if args.what == "memory":
        return memory(args)
    args.meeting = args.meeting or "set60"
    if args.what == "demo":
        out = [report(made_up(k), slow, "**MADE-UP SPEEDS AND PHRASES. This shows the tables work. It says nothing about any model.**")
               for k in ("pauses", "cap")]
    else:
        if not args.model:
            ap.error("report needs --model")
        plan, notes = measured_plan(args)
        out = report(plan, slow, "Calculated from chunk seconds measured on the laptop.", args.speakers_ratio, args.speech_ratio, notes)
    if args.out:
        args.out.write_text(json.dumps({"calculated": True, "made_up": args.what == "demo", "rows": out}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
