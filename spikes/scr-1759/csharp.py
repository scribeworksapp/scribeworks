"""Calls the server's own C# (K7): speaker join, clean-up guard and clean-up prompt.

The project is built once per Python process, then the built program runs for each call.
"""
import json
import os
import subprocess
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROJECT = HERE / "cs" / "Runner.csproj"
BUILD_TIMEOUT_S = 600
RUN_TIMEOUT_S = 120

_built = None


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


def build():
    """Build the runner (once per process). Returns the path of the built dll."""
    global _built
    if _built is None:
        out = HERE / "cs" / "bin" / "out"
        done = subprocess.run(
            ["nice", "-n", "10", "dotnet", "build", str(PROJECT), "-c", "Release", "-o", str(out), "-v", "q", "-nologo"],
            env=_env(), capture_output=True, text=True, timeout=BUILD_TIMEOUT_S)
        if done.returncode:
            raise RuntimeError(f"building the C# runner failed:\n{done.stdout}\n{done.stderr}")
        _built = out / "Runner.dll"
    return _built


def _call(command, payload):
    dll = build()
    with tempfile.TemporaryDirectory() as tmp:
        inp, out = Path(tmp) / "in.json", Path(tmp) / "out.json"
        inp.write_text(payload if isinstance(payload, str) else json.dumps(payload, ensure_ascii=False), encoding="utf-8")
        done = subprocess.run(["dotnet", str(dll), command, str(inp), str(out)], env=_env(),
                              capture_output=True, text=True, timeout=RUN_TIMEOUT_S)
        if done.returncode:
            raise RuntimeError(f"C# runner '{command}' exited {done.returncode}: {done.stderr.strip() or done.stdout.strip()}")
        return json.loads(out.read_text(encoding="utf-8"))


def join(cases):
    """[{windows, options}] -> [{turns, count, speakerOf}] from the server's SpeakerJoin."""
    return _call("join", cases)


def guard(name, cases, options=None):
    """[{id, raw, clean, mode}] -> [{id, keep, reason}] from the guard whose Name is `name` ("app" = MeaningGuard.Keep)."""
    return _call("guard", {"guard": name, "options": options or {}, "cases": cases})


def prompt(parts):
    """[{id, mode, lines: [{index, text}]}] -> [{id, messages: [{role, content}]}] from the server's CleanupPrompt."""
    return _call("prompt", parts)
