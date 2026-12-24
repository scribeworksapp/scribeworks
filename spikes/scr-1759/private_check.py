"""Privacy net: finds five words in a row that are in an internal meeting's reference or decodes and nowhere in public text.

    python private_check.py <file | A..B | --changes>...
        a file; a committed range (origin/main..HEAD); or --changes: staged and unstaged changes against HEAD plus every untracked file.
        Run --changes before a commit: a range only sees what is committed. A folder, a single revision or an empty diff exits 2.

Words are lower-cased and punctuation is dropped before comparing. Internal text is indexed after joining its entries in time order
(runs across neighbouring entries) and per speaker. Public text is joined per speaker (AMI has one or two words an entry) before runs are taken, and those runs, with
common_phrases.txt, are left out. It prints the file and line number of each hit and never the words.
Exit codes: 0 nothing found, 1 something found, 2 it could not check (a source is missing, or the argument is a folder, a bad range or an empty diff).
It is a net, not the rule: a shorter quote is just as forbidden.

Sources are looked for in the default places on the home host. Override them, for a test or another host, with
SCR1759_PRIVATE_REFS, SCR1759_PRIVATE_DECODES and SCR1759_PUBLIC_REFS (each a path list separated by `:`).
Internal references are the *.json files in the folders; internal decodes are `pieces[].text` in the *.json files in the folders.
"""
import json
import os
import re
import subprocess
import sys
from functools import lru_cache
from pathlib import Path

HERE = Path(__file__).resolve().parent
HOME = Path.home()
N = 5


class SourcesMissing(Exception):
    """A folder of internal or public text is not there, so nothing could be checked."""


def _paths(env: str, default: list[Path]) -> list[Path]:
    value = os.environ.get(env)
    return [Path(p) for p in value.split(":") if p] if value else default


def private_ref_dirs() -> list[Path]:
    return _paths("SCR1759_PRIVATE_REFS", [HOME / "_REPOS/scr-1513-run" / n for n in ("reference", "reference-consensus", "reference-whisper")])


def private_decode_dirs() -> list[Path]:
    return _paths("SCR1759_PRIVATE_DECODES", [HOME / "_REPOS/scr-1555-run/pieces"])


def public_ref_dirs() -> list[Path]:
    """Public references: the older English and Thai folders, plus the reference files of the new sets whose manifest exists.
    The reserve is never read here. A path may be a folder of .json files or one .json file."""
    run = Path(os.environ.get("SCR1759_RUN", HOME / "_REPOS/scr-1759-run"))
    old = HOME / "_REPOS/scr-1355-run/data"
    new = []
    for set_name in ("new-en", "new-th"):  # prepared ones only; the reserve is never read
        manifest = run / "data" / f"manifest-{set_name}.jsonl"
        if manifest.is_file():
            new += [Path(json.loads(line)["reference"]) for line in manifest.read_text().splitlines() if line.strip()]
    return _paths("SCR1759_PUBLIC_REFS", [old / "en/ref", old / "th/ref"] + new)


def words(text: str) -> list[str]:
    """Lower-case, drop apostrophes, turn every other non-letter and non-digit into a break."""
    return re.sub(r"[^\w]+", " ", text.lower().replace("'", "").replace("’", "")).split()


def runs(tokens: list[str]):
    for i in range(len(tokens) - N + 1):
        yield tuple(tokens[i:i + N])


def _entries(node):
    """Every dict with a `text` string, anywhere in the JSON, as (start, speaker, text)."""
    if isinstance(node, dict):
        if isinstance(node.get("text"), str):
            yield node.get("start"), node.get("speaker"), node["text"]
        for key, value in node.items():
            if key != "text":
                yield from _entries(value)
    elif isinstance(node, list):
        for value in node:
            yield from _entries(value)


def _json_files(folders: list[Path], what: str) -> list[Path]:
    files = []
    for folder in folders:
        if folder.is_file():
            files.append(folder)
            continue
        if not folder.is_dir():
            raise SourcesMissing(f"{what} folder is missing: {folder}")
        files += sorted(folder.glob("*.json"))
    if not files:
        raise SourcesMissing(f"{what} has no .json files")
    return files


def source_entries(folders: list[Path], what: str):
    """(file name, [(start, speaker, text)]) for every file of the sources, in time order."""
    for path in _json_files(folders, what):
        found = list(_entries(json.loads(path.read_text())))
        yield path.name, sorted(found, key=lambda e: (e[0] is None, e[0] or 0))


def source_lines(folders: list[Path], what: str):
    """(file name, text) for every entry of the sources."""
    for name, found in source_entries(folders, what):
        for _, _, text in found:
            yield name, text


def streams(found: list, per_speaker: bool = True, all_in_time: bool = True) -> list[list[str]]:
    """Word lists to take five-word runs from: every entry joined in time order (neighbouring entries), and each speaker's entries joined."""
    out = []
    if all_in_time:
        out.append([w for _, _, t in found for w in words(t)])
    if per_speaker:
        by = {}
        for _, spk, t in found:
            by.setdefault(spk, []).extend(words(t))
        out += list(by.values())
    return out


def speaker_lines(found: list, gap: float = 1.0) -> list[str]:
    """What one speaker said in a row: their entries joined, cut where they are quiet for `gap` seconds or more."""
    lines, by = [], {}
    for start, spk, t in found:
        by.setdefault(spk, []).append((start or 0.0, t))
    for entries in by.values():
        cur, last = [], None
        for start, t in entries:
            if last is not None and start - last >= gap and cur:
                lines.append(" ".join(cur))
                cur = []
            cur.append(t)
            last = start
        if cur:
            lines.append(" ".join(cur))
    return lines


def common_phrase_runs() -> set[tuple]:
    path = HERE / "common_phrases.txt"
    if not path.exists():
        raise SourcesMissing(f"{path} is missing")
    out = set()
    for line in path.read_text().splitlines():
        if line.strip() and not line.startswith("#"):
            out.update(runs(words(line)))
    return out


def public_runs(folders: list[Path]) -> set[tuple]:
    """Five-word runs of public text, taken per speaker after joining their entries (AMI has one or two words an entry)."""
    out = set()
    for _, found in source_entries(folders, "public references"):
        for w in streams(found, per_speaker=True, all_in_time=False):
            out.update(runs(w))
    return out


@lru_cache(maxsize=4)
def _index(refs: tuple, decodes: tuple, public: tuple) -> tuple[frozenset, frozenset]:
    """(private runs, public-or-common runs), both over five-word runs. The private side also has the runs that cross neighbouring entries and each speaker's entries."""
    private = set()
    for folders, what in ((list(map(Path, refs)), "internal references"), (list(map(Path, decodes)), "internal decodes")):
        for _, found in source_entries(folders, what):
            for w in streams(found):
                private.update(runs(w))
    ordinary = common_phrase_runs() | public_runs(list(map(Path, public)))
    return frozenset(private), frozenset(ordinary)


def index() -> tuple[frozenset, frozenset]:
    return _index(tuple(map(str, private_ref_dirs())), tuple(map(str, private_decode_dirs())), tuple(map(str, public_ref_dirs())))


def hits(lines: list[tuple[int | None, str]], exclude_public: bool = True) -> list[int]:
    """Line numbers where a five-word run starts that is private and not ordinary.

    `lines` is (line number, text); a None number breaks the run (the start of a new hunk). Runs may cross line breaks.
    With exclude_public=False it is the plain rule, only for showing what the exclusion does."""
    private, ordinary = index()
    found = []
    segments, current = [], []
    for number, text in lines:
        if number is None:
            segments.append(current)
            current = []
            continue
        current += [(w, number) for w in words(text)]
    segments.append(current)
    for tokens in segments:
        for i in range(len(tokens) - N + 1):
            run = tuple(t[0] for t in tokens[i:i + N])
            if run in private and (not exclude_public or run not in ordinary):
                found.append(tokens[i][1])
    return sorted(set(found))


def contains_private(text: str) -> bool:
    """True when the text holds a private five-word run. Used by verdict.py before it saves anything."""
    return bool(hits(list(enumerate(text.splitlines(), 1))))


def file_lines(path: Path) -> list[tuple[int | None, str]]:
    return list(enumerate(path.read_text(errors="replace").splitlines(), 1))


def _top() -> Path:
    """The top folder of the repository the command is run in (from any subfolder)."""
    done = subprocess.run(["git", "rev-parse", "--show-toplevel"], capture_output=True, text=True)
    if done.returncode:
        raise SourcesMissing("not inside a git repository")
    return Path(done.stdout.strip())


def _git(*args: str) -> str:
    """Runs git from the top folder, so every name it gives is relative to the top, whatever folder we are in."""
    done = subprocess.run(["git", "-C", str(_top()), *args], capture_output=True, text=True)
    if done.returncode:
        raise SourcesMissing(f"git {' '.join(args)} failed: {done.stderr.strip().splitlines()[-1:]}")
    return done.stdout


def diff_lines(range_: str) -> dict[str, list[tuple[int | None, str]]]:
    """Added lines of a git diff (a range, or `HEAD` for everything staged and unstaged), per file; a break between hunks."""
    out = _git("diff", "-U0", "--no-color", range_)
    files: dict[str, list] = {}
    name, number = None, 0
    for line in out.splitlines():
        if line.startswith("+++ "):
            name = line[6:] if line.startswith("+++ b/") else None
            if name:
                files.setdefault(name, [])
        elif line.startswith("@@") and name:
            number = int(re.search(r"\+(\d+)", line).group(1))
            files[name].append((None, ""))
        elif line.startswith("+") and name:
            files[name].append((number, line[1:]))
            number += 1
    return files


def untracked_lines() -> dict[str, list[tuple[int | None, str]]]:
    """Every untracked file that is not ignored, in full. Binary files are skipped and said so on stderr."""
    top = _top()
    out = {}
    for name in _git("ls-files", "--others", "--exclude-standard", "-z").split("\0"):
        if not name:
            continue
        path = top / name
        if b"\0" in path.read_bytes()[:8000]:
            print(f"skipped binary file {name}", file=sys.stderr)
            continue
        out[name] = file_lines(path)
    return out


def targets_of(arg: str) -> dict[str, list[tuple[int | None, str]]]:
    """What an argument stands for: a file, `--changes` (staged and unstaged changes plus untracked files), or a committed range `A..B`."""
    if arg == "--changes":
        return {**diff_lines("HEAD"), **untracked_lines()}
    path = Path(arg)
    if path.is_dir():
        raise SourcesMissing(f"{arg} is a folder; name a file, a range A..B or --changes")
    if path.is_file():
        return {arg: file_lines(path)}
    if ".." not in arg:
        raise SourcesMissing(f"{arg} is not a file; for a committed change use a range A..B, for uncommitted work use --changes")
    return diff_lines(arg)


def main(argv: list[str]) -> int:
    if not argv:
        print(__doc__)
        return 2
    try:
        index()
        found, checked = False, 0
        for arg in argv:
            targets = targets_of(arg)
            if not any(lines for lines in targets.values()):
                raise SourcesMissing(f"{arg}: nothing to check (an empty diff or no new lines)")
            for name, lines in targets.items():
                checked += 1
                for number in hits(lines):
                    found = True
                    print(f"{name}:{number}")
    except SourcesMissing as e:
        print(f"cannot check: {e}", file=sys.stderr)
        return 2
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
