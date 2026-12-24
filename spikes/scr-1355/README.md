# SCR-1355: which way of cutting audio works best with each speech model

A measurement spike. This branch is never merged. It copies the app's cutting, speaker and decoding steps in Python, runs them over meetings with known transcripts, and scores the result.

`run.py` is the only command. The `data_*.py` scripts make the test set. Audio, models, caches and results live outside the repo, in `~/_REPOS/scr-1355-run` (set `SCR1355_RUN` to move it).

```bash
cd spikes/scr-1355
PY="nice -n 10 $HOME/_REPOS/scr-1355-run/.venv/bin/python"

$PY run.py check                      # model checksums, ports against the app's TypeScript (needs node 26), the scorer's own checks
$PY run.py one TS3003a parakeet       # one meeting at today's settings
$PY run.py one TS3003a parakeet --cap 28 --order token --window 5

$PY run.py queue baseline.json --dry  # what would run
$PY run.py queue baseline.json        # runs what isn't done yet; safe to stop and start again
$PY run.py speakers --windows 10,5,3  # speaker windows only

$PY run.py table --set en-tune        # every setting, pooled over the set's meetings
$PY run.py compare --set en-tune      # difference from today's settings, with 95% intervals
$PY run.py show TS3003a__parakeet__cap15-p300-turns-w10 --from 60   # reference and found text side by side
$PY run.py rescore                    # after a change to the scorer; decodes nothing

$PY run.py time set60 parakeet        # fresh process, no cache, seconds per stage and chunk, peak memory
$PY run.py time set60 parakeet --order overlap --both   # speaker finder and speech model at the same time
```

Two queues can share one list, one model process each: `queue list.json --models whisper-small` and `queue list.json --models parakeet,sensevoice,thai`. They share the decode cache, and the second waits if both want the same speaker windows.

## A settings list

A JSON list. Any value can be a list, and every combination runs. What you leave out stays at today's value.

```json
[{ "set": "en-tune", "model": ["parakeet", "sensevoice"], "cap_s": [15, 20, 28], "order": ["turns", "overlap"] }]
```

| Key | Today | Meaning |
|---|---|---|
| `cap_s` | 15 | longest phrase |
| `pause_ms` | 300 | silence that ends a phrase, in steps of 20 |
| `order` | `turns` | `turns`: phrases are cut where the speaker changes. `overlap`: cut at pauses only, and the phrase goes to the speaker with most overlap. `token`: cut at pauses only, each word goes to the speaker at its time (not Whisper, which gives no times) |
| `window_min` | 10 | speaker window |
| `join_threshold` | 0.5 | cosine for joining speakers across windows |
| `cut_level` | 0.06 | what the 95th percentile of frame level is raised or lowered to, for cutting only |
| `decode_level` | none | the same rule for the samples the models get; none leaves them as they are |
| `cutter` | `app` | `app`, `floor` or `silero`, below |
| `cut_gain` | `level` | `none`: cut the raw audio, as the app would; `cut_level` is then ignored |
| `merge_gap_ms` | none | join neighbouring phrases while the whole, silence included, fits the cap and the silence between them is at most this long |
| `engine` | `1.12.35` | sherpa-onnx release that decodes; `1.13.5` for Parakeet only, below |
| `dither` | none | random noise added to the samples before decoding, as a standard deviation; the same noise for the same length |
| `pad_s` | none | seconds of silence added after every phrase before decoding |
| `retry` | none | `thirds@2`, `halves@2` or `pad6@2`: a second decode for a phrase with too little text, below (not Whisper) |
| `phrase_level` | none | 0.06: each finished phrase is raised so the 95th percentile of its own frames is at this level, just before decoding. Never lowered. Works while recording, unlike `decode_level`, which needs the whole file |
| `gain_limit` | none | the most `phrase_level` may raise a phrase, so one with next to nothing in it stays quiet |
| `weights` | `int8` | `float`: Parakeet before int8, to size what int8 costs. Put the files of `csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3` in `data/models/parakeet-float`; 2.7 GB of memory |

The rows from `cutter` down are extra to the planned sweep. A run that leaves them alone keeps the name and content it had before they existed.

## Parakeet's empty phrases

sherpa-onnx 1.12.35, the app's, works out the variance of Parakeet's features as mean of squares minus squared mean in 32-bit floats. In a quiet recording some high bands hardly vary, the difference loses all its precision, those bands blow up and the int8 encoder returns nothing. [PR 3857](https://github.com/k2-fsa/sherpa-onnx/pull/3857) fixed it in 1.13.5. The other three models don't use that code.

`engine` runs Parakeet on the fixed release in its own process. The venv has to be in the run folder:

```
uv venv --python 3.12 ~/_REPOS/scr-1355-run/.venv1135
VIRTUAL_ENV=~/_REPOS/scr-1355-run/.venv1135 uv pip install sherpa-onnx==1.13.5 numpy soundfile psutil
```

`parakeet-fixed.json` is the sweep on it. Everything else stays on 1.12.35, so those Parakeet runs say what the app does today.

## The second decode

The Thai model often stops part way through a phrase of 12 to 15 s and stays silent to the end. With `retry`, a phrase that has at least 2 s of voice in a stretch without a single token is decoded again in three pieces (or two, or whole with silence after it), and the version with more tokens is kept. The number after `@` is the seconds of voice. A run with `retry` carries `counts.again`: how many phrases were decoded again, how many were kept, and the extra audio. `retry.json` is the list for the tuning sets. `level.json` tries `phrase_level` and the float model.

## The cutters

- **`app`:** the app's `phraseSegmenter.ts`. On steady room noise it never finds a pause, and on quiet recordings without the gain it misses nearly everything.
- **`floor`:** the app's cutter, with the level measured after a first-order high-pass (0.97), which takes out the rumble that hides speech. Its start and stop lines are 2 and 1.4 times the 10th percentile of the last 10 seconds of levels, in place of the fixed minimums, the floor that freezes while a phrase is open, and the steady-noise recovery.
- **`silero`:** Silero's voice detector, run by sherpa-onnx at its defaults, with `pause_ms` as its shortest silence. The cap cuts at the quietest point, as the app does. The model's address, size and checksum are in `vad.py`; put the file in `data/models`.

All three look back only, so they could run while recording. `floor`'s numbers were chosen on the tuning sets from pause counts and words covered, never from word errors.

`$PY run.py cuts` prints what each cutter does to the tuning sets, with no speech model. `discover.json` is the list for trying `floor` and `silero` with the models.

## How it scores

- **English:** whisper's `EnglishTextNormalizer`, then `jiwer`. **Thai:** characters, with spaces and punctuation removed. Digits become Thai number words and `ๆ` becomes the repeated word, because the LOTUSDIS references write both out in full. Latin letters stay, so an English word in the wrong script counts as wrong.
- **Near a cut:** reference words within 1 second of a cut. A word can be near two kinds of cut and then counts in both. Added words go to the nearest aligned word. For Thai this is approximate: the references have utterance times only, so characters are spread evenly over each utterance.
- **What a cut costs:** speaker changes are hard with or without a cut, so "near a turn cut" against "elsewhere" overstates it. `compare` also scores the words near the base run's cuts in both runs.
- **Wrong speaker:** the share of aligned words given to the wrong person, after the best one-to-one match of found to real speakers. Some Thai utterances hold two people at once; either one counts as right.
- **cp:** each person's words against one found speaker's, best pairing. Worked out here, because `meeteval` needs Python headers this laptop doesn't have.
- **Empty and no words:** pieces the model returned nothing for, and lines that hold no word after normalising, such as Whisper's "(static)". Add the two to compare models.
- **Slipped:** aligned words more than 2 seconds from the line they were matched to. If this is high, don't trust the speaker numbers.
- **Intervals:** blocks of 60 seconds of reference, drawn 2,000 times, the same blocks for both runs.

The cutter has fixed minimum levels, so each file gets a gain that puts the 95th percentile of frame level at 0.06 (`cut_level`). The gain is for cutting only; the models get the samples as they are. It is saved with each run. The app has no such gain.

To leave a queue running: `setsid bash -c 'echo $$ > ~/_REPOS/scr-1355-run/logs/q.pid; exec nice -n 10 ~/_REPOS/scr-1355-run/.venv/bin/python run.py queue baseline.json' > ~/_REPOS/scr-1355-run/logs/q.log 2>&1 < /dev/null &`. The shell writes its own pid, because `$!` after `setsid` can be a process that has already ended.

Seconds stored in `results/runs` come from the decode cache and were taken under load. Only `results/timing` is for speed, and a timing taken on a busy machine is marked `loaded`.
