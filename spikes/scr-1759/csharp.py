"""Calls the server's own C# (K7): speaker join, clean-up guard and clean-up prompt.

The project is built once per Python process, then the built program runs for each call.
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
KEEP_BUILDS = 4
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


def source_hash():
    """Hash of the paths and contents of everything that goes into the build: this folder's cs/, every referenced
    project's folder (not bin or obj), and the files that set how the app is built."""
    folders = {p.parent for p in _referenced(PROJECT)}
    files = []
    for folder in sorted(folders):
        for root, dirs, names in os.walk(folder):
            dirs[:] = sorted(d for d in dirs if d not in _SKIP_DIRS)
            files += [Path(root) / n for n in sorted(names)]
    for folder in (REPO, REPO / "src"):
        files += [f for f in sorted(folder.iterdir()) if f.is_file() and (f.name in _BUILD_FILES or f.name.startswith(("Directory.Build.", "BannedSymbols")))]
    digest = hashlib.sha256()
    for f in sorted(set(files)):
        digest.update(str(f.relative_to(REPO) if f.is_relative_to(REPO) else f).encode() + b"\0")
        digest.update(hashlib.sha256(f.read_bytes()).digest())
    return digest.hexdigest()[:20]


def _prune(keep):
    """Remove old builds beyond the newest few, never one that a run holds (it holds a shared lock on .use)."""
    done = sorted((d for d in BUILDS.iterdir() if (d / "built.ok").exists()), key=lambda d: (d / "built.ok").stat().st_mtime, reverse=True)
    for old in done[KEEP_BUILDS:]:
        if old.name == keep:
            continue
        with open(old / ".use", "a+") as use:
            try:
                fcntl.flock(use, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                continue
            (old / "built.ok").unlink()
            shutil.rmtree(old, ignore_errors=True)


def build():
    """Build for the code as it is now and return the folder. A folder is named by the hash of the sources, written
    in full (--no-incremental) for a new hash, and used only once its marker file exists."""
    name = source_hash()
    target = BUILDS / name
    BUILDS.mkdir(parents=True, exist_ok=True)
    with open(BUILDS / ".build-lock", "a+") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if not (target / "built.ok").exists():
            shutil.rmtree(target, ignore_errors=True)
            done = subprocess.run(
                ["nice", "-n", "10", "dotnet", "build", str(PROJECT), "-c", "Release", "-o", str(target), "--no-incremental", "-v", "q", "-nologo"],
                env=_env(), capture_output=True, text=True, timeout=BUILD_TIMEOUT_S)
            if done.returncode:
                shutil.rmtree(target, ignore_errors=True)
                raise RuntimeError(f"building the C# runner failed:\n{done.stdout}\n{done.stderr}")
            (target / "built.ok").write_text(name)
            _prune(name)
    return target


def _call(command, payload):
    # The shared lock on .use keeps another process from removing this build while the program runs.
    while True:
        target = build()
        use = open(target / ".use", "a+")
        fcntl.flock(use, fcntl.LOCK_SH)
        if (target / "built.ok").exists():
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
    `options` is {threshold, numClusters, minShare, minSeconds}, or the string "default" for the server's own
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
