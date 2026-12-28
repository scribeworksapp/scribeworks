"""Calls the server's own C# (K7): speaker join, clean-up guard and clean-up prompt.

The project is built once for each state of its sources, and every call checks that state first.
"""
import fcntl
import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROJECT = HERE / "cs" / "Runner.csproj"
BUILD_TIMEOUT_S = 600
RUN_TIMEOUT_S = 120

REPO = HERE.parent.parent
BUILDS = HERE / "cs" / "bin" / "builds"
KEEP_BUILDS = 5
MAX_BUILD_TRIES = 3
_SKIP_DIRS = {"bin", "obj"}
_BUILD_FILES = (".editorconfig", "global.json", "nuget.config", "NuGet.Config", "Directory.Packages.props")


def _env():
    env = dict(os.environ)
    root = Path.home() / ".dotnet-sdk10"
    env.setdefault("DOTNET_ROOT", str(root))
    env["PATH"] = f"{env['DOTNET_ROOT']}{os.pathsep}{env['PATH']}"
    env.setdefault("DOTNET_CLI_HOME", str(Path.home() / ".dotnet-home"))
    env["UseSharedCompilation"] = "false"
    env["DOTNET_CLI_USE_MSBUILD_SERVER"] = "0"
    env["DOTNET_NOLOGO"] = "1"
    return env


def _referenced(project):
    """The project and every project it references, by path."""
    seen, todo = [], [project]
    while todo:
        one = todo.pop()
        if one in seen:
            continue
        seen.append(one)
        for ref in re.findall(r'<ProjectReference\s+Include="([^"]+)"', one.read_text(encoding="utf-8")):
            todo.append((one.parent / ref.replace("\\", "/")).resolve())
    return seen


def _source_files():
    folders = {p.parent for p in _referenced(PROJECT)}
    files = []
    for folder in sorted(folders):
        for root, dirs, names in os.walk(folder):
            dirs[:] = sorted(d for d in dirs if d not in _SKIP_DIRS)
            files += [Path(root) / n for n in sorted(names)]
    # Every folder above the project, up to the repository, and src/ (the app's own Directory.Build.props), can hold
    # files that change how it builds.
    above = [PROJECT.parent, *PROJECT.parent.parents]
    above = above[:above.index(REPO) + 1] + [REPO / "src"]
    for folder in above:
        files += [f for f in sorted(folder.iterdir()) if f.is_file() and (f.name in _BUILD_FILES or f.name.startswith(("Directory.Build.", "BannedSymbols")))]
    return sorted(set(files))


def snapshot():
    """(hash, change times): the hash covers the paths and contents of everything that goes into the build; the change
    times (st_ctime_ns) show a file that was changed and put back while the hash was being taken or a build ran."""
    digest = hashlib.sha256()
    times = []
    for f in _source_files():
        digest.update(str(f.relative_to(REPO)).encode() + b"\0")
        digest.update(hashlib.sha256(f.read_bytes()).digest())
        times.append((str(f), f.stat().st_ctime_ns))
    return digest.hexdigest()[:20], tuple(times)


def source_hash():
    return snapshot()[0]


def _last_use(folder):
    use = folder / ".use"
    return use.stat().st_mtime if use.exists() else (folder / "built.ok").stat().st_mtime


def _prune(keep):
    """Under the build lock: remove the folders of killed builds (no built.ok), then builds beyond the newest few by
    last use. A build a running program holds (a shared lock on .use) is never removed."""
    for folder in [d for d in BUILDS.iterdir() if d.is_dir() and d.name != keep]:
        done = (folder / "built.ok").exists()
        if not done:
            shutil.rmtree(folder, ignore_errors=True)  # nobody else can be building: we hold the build lock
    finished = sorted((d for d in BUILDS.iterdir() if d.is_dir() and (d / "built.ok").exists()), key=_last_use, reverse=True)
    for old in finished[KEEP_BUILDS:]:
        if old.name == keep:
            continue
        with open(old / ".use", "a+") as use:
            try:
                fcntl.flock(use, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                continue
            (old / "built.ok").unlink()
            shutil.rmtree(old, ignore_errors=True)


def _run_build(target):
    # --no-incremental: dotnet decides what to compile from file times, and a file put back from an older copy keeps
    # an old time, so a build for new sources could otherwise reuse old output.
    done = subprocess.run(
        ["nice", "-n", "10", "dotnet", "build", str(PROJECT), "-c", "Release", "-o", str(target), "--no-incremental", "-v", "q", "-nologo"],
        env=_env(), capture_output=True, text=True, timeout=BUILD_TIMEOUT_S)
    if done.returncode:
        raise RuntimeError(f"building the C# runner failed:\n{done.stdout}\n{done.stderr}")


def build():
    """Build for the code as it is now and return the folder. A folder is named by the hash of the sources and used
    only once its marker file exists. The marker is written only when the sources (contents and change times) are the
    same after the build as before it; if not, the folder is removed and the build runs again, at most 3 times."""
    BUILDS.mkdir(parents=True, exist_ok=True)
    with open(BUILDS / ".build-lock", "a+") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        for _ in range(MAX_BUILD_TRIES):
            before = snapshot()
            target = BUILDS / before[0]
            if (target / "built.ok").exists():
                _prune(before[0])
                return target
            shutil.rmtree(target, ignore_errors=True)
            try:
                _run_build(target)
            except BaseException:
                shutil.rmtree(target, ignore_errors=True)
                raise
            if snapshot() == before:
                (target / "built.ok").write_text(before[0])
                _prune(before[0])
                return target
            shutil.rmtree(target, ignore_errors=True)
    raise RuntimeError(f"the C# runner's sources changed during each of {MAX_BUILD_TRIES} builds; stop editing cs/ or src/ while tests run")


def _call(command, payload):
    # The shared lock on .use keeps another process from removing this build while the program runs.
    while True:
        target = build()
        use = open(target / ".use", "a+")
        fcntl.flock(use, fcntl.LOCK_SH)
        if (target / "built.ok").exists():
            os.utime(target / ".use")  # last use, for pruning
            break
        use.close()
    try:
        with tempfile.TemporaryDirectory() as tmp:
            inp, out = Path(tmp) / "in.json", Path(tmp) / "out.json"
            inp.write_text(payload if isinstance(payload, str) else json.dumps(payload, ensure_ascii=False), encoding="utf-8")
            done = subprocess.run(["dotnet", str(target / "Runner.dll"), command, str(inp), str(out)], env=_env(),
                                  capture_output=True, text=True, timeout=RUN_TIMEOUT_S)
            if done.returncode:
                raise RuntimeError(f"C# runner '{command}' exited {done.returncode}: {done.stderr.strip() or done.stdout.strip()}")
            return json.loads(out.read_text(encoding="utf-8"))
    finally:
        use.close()


def join(cases):
    """[{windows, options}] -> [{turns, count, speakerOf}] from the server's SpeakerJoin.
    `options` is {threshold, numClusters, minShare, minSeconds, apartSeconds, apartThreshold}, or the string "default" for the server's own
    JoinOptions.Default (no People count)."""
    return _call("join", cases)


def guard(name, cases, options=None):
    """[{id, raw, clean, mode}] -> [{id, keep, reason}] from the guard whose Name is `name` ("app" = MeaningGuard.Keep).
    "app" is MeaningGuard.Keep only: it does not run the server's vocabulary check (KeepsTerms), which matters
    only when a vocabulary is given. Don't call figures made with a vocabulary the server's own decision."""
    return _call("guard", {"guard": name, "options": options or {}, "cases": cases})


def prompt(parts):
    """[{id, mode, lines: [{index, text}]}] -> [{id, messages: [{role, content}]}] from the server's CleanupPrompt."""
    return _call("prompt", parts)
