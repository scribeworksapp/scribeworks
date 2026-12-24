"""Privacy net: finds five words in a row that are in an internal meeting's reference or decodes and nowhere in public text.

    python private_check.py <file or git range>...    e.g.  python private_check.py spikes/scr-1759/rules/x.ts  |  python private_check.py origin/main..HEAD

Words are lower-cased and punctuation is dropped before comparing. Runs that also occur in the public references or in
common_phrases.txt are left out. It prints the file and line number of each hit and never the words.
Exit codes: 0 nothing found, 1 something found, 2 a source could not be found (nothing was checked).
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
    run = Path(os.environ.get("SCR1759_RUN", HOME / "_REPOS/scr-1759-run"))
    old = HOME / "_REPOS/scr-1355-run/data"
    defaults = [old / "en/ref", old / "th/ref"] + sorted(run.glob("data/*/ref")) + sorted(run.glob("data/*/ref-*"))
    return _paths("SCR1759_PUBLIC_REFS", defaults)


def words(text: str) -> list[str]:
    """Lower-case, drop apostrophes, turn every other non-letter and non-digit into a break."""
    return re.sub(r"[^\w]+", " ", text.lower().replace("'", "").replace("’", "")).split()


def runs(tokens: list[str]):
    for i in range(len(tokens) - N + 1):
        yield tuple(tokens[i:i + N])


def _texts(node):
    """Every string under a `text` key, anywhere in the JSON."""
    if isinstance(node, dict):
        for key, value in node.items():
            if key == "text" and isinstance(value, str):
                yield value
            else:
                yield from _texts(value)
    elif isinstance(node, list):
        for value in node:
            yield from _texts(value)


def _json_files(folders: list[Path], what: str) -> list[Path]:
    files = []
    for folder in folders:
        if not folder.is_dir():
            raise SourcesMissing(f"{what} folder is missing: {folder}")
        files += sorted(folder.glob("*.json"))
    if not files:
        raise SourcesMissing(f"{what} has no .json files")
    return files


def source_lines(folders: list[Path], what: str):
    """(file name, text) for every line of text in the sources."""
    for path in _json_files(folders, what):
        for text in _texts(json.loads(path.read_text())):
            yield path.name, text


def common_phrase_runs() -> set[tuple]:
    path = HERE / "common_phrases.txt"
    if not path.exists():
        raise SourcesMissing(f"{path} is missing")
    out = set()
    for line in path.read_text().splitlines():
        if line.strip() and not line.startswith("#"):
            out.update(runs(words(line)))
    return out


@lru_cache(maxsize=4)
def _index(refs: tuple, decodes: tuple, public: tuple) -> tuple[frozenset, frozenset]:
    """(private runs, public-or-common runs), both over five-word runs."""
    private = set()
    for folders, what in ((list(map(Path, refs)), "internal references"), (list(map(Path, decodes)), "internal decodes")):
        for _, text in source_lines(folders, what):
            private.update(runs(words(text)))
    ordinary = set(common_phrase_runs())
    for _, text in source_lines(list(map(Path, public)), "public references"):
        ordinary.update(runs(words(text)))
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


def diff_lines(range_: str) -> dict[str, list[tuple[int | None, str]]]:
    """Added lines of a git range, per file; a break between hunks."""
    out = subprocess.run(["git", "diff", "-U0", "--no-color", range_], capture_output=True, text=True, check=True).stdout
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


def main(argv: list[str]) -> int:
    if not argv:
        print(__doc__)
        return 2
    try:
        index()
    except SourcesMissing as e:
        print(f"cannot check: {e}", file=sys.stderr)
        return 2
    found = False
    for arg in argv:
        targets = {arg: file_lines(Path(arg))} if Path(arg).is_file() else diff_lines(arg)
        for name, lines in targets.items():
            for number in hits(lines):
                found = True
                print(f"{name}:{number}")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
