# SCR-1759: prove the accuracy changes

Measurement only. No app code ships from here. The rules are in `protocol.md`, the bars in `bars.json`.

Data and results live outside git in `~/_REPOS/scr-1759-run` (`SCR1759_RUN` overrides it). Python for models and scoring:
`~/_REPOS/scr-1355-run/.venv/bin/python -B`. Run a test file from this folder:

    cd spikes/scr-1759 && timeout 120 <python> -m unittest tests.test_rules       # before a report: python -m unittest discover -s tests

Tests that need a model or an internal recording are in classes ending in `OnHost`. Each module keeps its own usage in its docstring.

| Module | Contract | What it is for |
|---|---|---|
| `sets.py` | K1 | The recordings of every set; `recordings(name)`; `ReserveLocked`, `NotPrepared`, `BadRow` |
| `seams.ts`, `rules/voice.ts` | K2 | Where a change plugs in; the one copy of the app's voice measure |
| `arms/<name>.json` | K3 | One setup of the app; `arms/app.json` is today's |
| `runner.py` | K4 | Runs a recording or a quiet clip through the app's own code |
| `freeze.py`, `slots.py` | K4 | The freeze (`check`, `record`, `history`, `arm_hash`) and the decode queue |
| `scoring.py` | K5 | `score`, `pooled`, `compare`; the `Row` |
| `verdict.py` | K6 | `write`, `load`, `final`; a verdict worked out from `bars.json` |
| `cs/`, `csharp.py` | K7 | Calls the server's own C# join, guard and prompt |
| `private_check.py` | K8 | Finds five words of an internal meeting in a file or git range; exit 0, 1 or 2 |
| `problems/<name>.py`, `problems/__init__.py` | K9 | Each change counts its own problem; the loader finds the files by name |
| `listen.py` | K10 | The listening queue for lines only a person can judge |
| `nonspeech.py` | K11 | Clips with no speech |
| `cleanup_replies.py` | K12 | Clean-up replies before any check has looked at them |
| `protocol.md`, `bars.json`, `common_phrases.txt` | | The rules, the bars, the everyday phrases the privacy check leaves out |
| `fixtures/meeting/` | | A made-up 60 s recording (tones and noise), its reference, rttm and two speaker windows. `make.py` rebuilds it |

Modules from K2 on belong to later tasks and may not exist yet.

## Privacy

Before a commit run `python private_check.py --changes` (from any folder of the repository). It checks everything not yet committed: staged and unstaged
changes and every new file. After a commit use a range, `python private_check.py origin/main..HEAD`; before attaching a file, name the file.
Exit 1 means a hit (file and line only), exit 2 means it could not check (missing sources, a folder, a single revision, an empty diff). It is a net:
a shorter quote is just as forbidden.
