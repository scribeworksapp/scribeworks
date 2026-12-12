# Clean-up contracts (C-CL1 to C-CL5)

SCR-4's clean-up shapes. Owner: Agent 0b-1 (the stub views and these goldens); implementer: S3 (the real views). Readers (the web shell, the phone shell, S3's tests) compare payloads with these files by key set and value kind. A null in a golden matches null or any kind, and an array is checked against its first element. JSON is camelCase; ids and kinds are lower-camel strings; every label is made on the server.

Column names are those of `CleanTranscript` and `CleanSegment` (`Features/Cleanup/Data`), `User`, and `VocabularyHeardAs`.

## Files

| File | Shape |
|---|---|
| `cleanup-none.json` | `CleanupView` of a recording that was never cleaned up (auto on, model set, no row) |
| `cleanup-off.json` | auto clean-up off for the caller (S16) |
| `cleanup-not-set-up.json` | no model set up (S12); the admin variant with the `setUp` action |
| `cleanup-queued.json`, `cleanup-running.json` | a job waiting, a job running (S9) |
| `cleanup-ready.json` | cleaned, no banner (S10) |
| `cleanup-kept-raw.json` | cleaned, some segments kept raw (S14) |
| `cleanup-vocabulary-changed.json` | cleaned, a vocabulary form added since the run (S13) |
| `cleanup-partial.json` | some parts failed, the rest kept (S15) |
| `cleanup-failed.json` | nothing cleaned (S11) |
| `cleanup-page.json` | the lenient shape embedded as `cleanup` in every `recording-page*.json`; every other `cleanup-*.json` matches it |
| `changes.json` | `ChangesView` (C-CL3) |
| `request.json` | the C-CL4 body |
| `error-not-found.json`, `error-no-clean-text.json`, `error-bad-request.json`, `error-not-set-up.json` | the 404, 404 (no clean text), 400 (field error) and 409 replies |

## Endpoints

- C-CL1 `GET /api/recordings/{id}`: `RecordingPageView.cleanup` (a viewer gets their own default mode and open-in setting, and the recording's state).
- C-CL2 `GET /api/recordings/{id}/cleanup`: the same view. 404 unless the recording is the caller's.
- C-CL3 `GET /api/recordings/{id}/cleanup/changes`: 404 `error-no-clean-text` unless state is ready or partial.
- C-CL4 `POST /api/recordings/{id}/cleanup` `{ mode?, partIndex? }`: 202 with the view. 404, then 400 (`field` is `mode` or `partIndex`), then 409 when no model is set up. The 409 has no code in its body: the reader tells it by status on this call (its text is `error-not-set-up.json`).
- C-CL5 `GET /api/recordings/{id}/transcript?format=txt|md|srt|vtt&version=raw|clean`: `raw` or absent is today's bytes; `clean` is the clean text of each segment (a raw segment with no clean row keeps its raw text) and 404 `error-no-clean-text` without clean text; any other version is a 400 on `version`.

## State (`state`)

| Value | When |
|---|---|
| `queued`, `running`, `failed`, `partial`, `ready` | `CleanTranscript.State` of the recording's row |
| `notSetUp` | no row and `ILlmSettings` has no endpoint |
| `off` | no row, an endpoint, and `User.CleanupAuto` false |
| `none` | no row, an endpoint, and `User.CleanupAuto` true (uploaded before clean-up existed, D22) |

A row always wins over `notSetUp`, `off` and `none`: existing clean text stays viewable when the model goes away. A `queued` or `running` row can still hold the previous run's clean text (`segments` is filled only for `ready` and `partial`, so the page shows raw until the new run finishes).

## `CleanupView`

| Field | Source |
|---|---|
| `mode` | `CleanTranscript.Mode` (the stored text's mode), lower-camel; null when there is no stored text |
| `defaultMode` | the caller's `User.CleanupDefaultMode` |
| `openIn` | the caller's `User.CleanupOpenIn` (`clean` or `raw`) |
| `pillLabel` | by state: none "Not cleaned up", off "Clean-up off", notSetUp "Not set up", queued "Waiting to clean up", running "Cleaning up {percent}%", ready "Cleaned · {Mode}", partial "Cleaned {PartsDone} of {PartsTotal} parts", failed "Clean-up failed" |
| `progress` | running only: `partsDone` = `PartsDone`, `partsTotal` = `PartsTotal`, `percent` = `PartsDone * 100 / PartsTotal`, `label` "part {PartsDone + 1} of {PartsTotal}"; otherwise null |
| `banner` | see below |
| `card` | ready and partial: `modeLabel` from `Mode`; `cleanedLabel` from `CleanedAt` (in the recording's offset); `modelLabel` = `ModelName`; `changesLabel` "{RemovedWords} words removed · {Rewrites} rewrites"; `vocabularyLabel` "{VocabularyFixes} fixes, {n} words: ..." from the run's `VocabularyApplication` rows; `keptRawLabel` "none" or "{KeptRawCount} lines". Otherwise null |
| `failedParts` | `CleanTranscript.FailedParts`: `partIndex` = `PartIndex`; `fromLabel` and `toLabel` = clock time of the raw segment at `FromIndex` and the end of the one at `ToIndex`. Empty unless partial |
| `modes` | always the three modes; `isDefault` is `id == defaultMode` |
| `segments` | ready and partial only. One per raw segment, ordered by `StartMs` then `Index` as the recording page orders them. A raw segment with a `CleanSegment`: `index` = `Index`; `startMs` and `timeLabel` from the raw segment of that index; `text` = `Text`; `paragraphStart` = `ParagraphStart`; `keptRaw` = `KeptRaw`; `fixes` from `Fixes` (`start`, `end`, `heardAs`, `writeAs` as stored; `listLabel` "Your vocabulary" for `mine`, "Server vocabulary" for `server`). A raw segment with no `CleanSegment` (a failed part): its raw text, `keptRaw` true, `paragraphStart` false, no fixes. A split line's clean text is cut with it, or both halves are raw and `keptRaw` when there is no safe cut |

## `banner`

| `kind` | When | `action` |
|---|---|---|
| `running` | queued or running | none |
| `failed` | failed; the text names `FailureKind` in words ("didn't answer", "rejected the key", "reply was empty") | `retry` "Retry" |
| `partFailed` | partial | `retryPart` "Retry part", `partIndex` of the first failed part |
| `vocabularyChanged` | ready, and a `VocabularyHeardAs.AddedAt` after `CleanTranscript.StartedAt` has its form in this recording's raw text (S13, via `AffectedRecordings` with `onlyRecordingId`); the text names the first term and count | `cleanUpAgain` "Clean up again" |
| `keptRaw` | ready and `KeptRawCount > 0` | none |
| `off` | state `off` or `none` | `cleanUp` "Clean up · {default mode}" |
| `notSetUp` | state `notSetUp` | admin: `setUp` "Set up an AI model"; anyone else: none |

When more than one applies, the order is failed, partFailed, vocabularyChanged, keptRaw.

## `ChangesView`

`segments[]`: one per raw segment, ordered like `CleanupView.segments`; a segment with no `CleanSegment` has the raw text on both sides of the diff, so every token is `same`. `index`, `startMs` (the raw segment's start, the source of the view's `startMs`, for click-to-seek) and `timeLabel` as in the view; `tokens` = `WordDiff.Diff(raw text, CleanSegment.Text, CleanupFixSpans.From(CleanSegment.Fixes))`, with `kind` the lower-camel `DiffKind` and `heardAs` set only for `vocab`. `legend[]` is fixed text: same "Unchanged", removed "Removed", added "Added or reworded", vocab "Fixed by your vocabulary".

## What the stub does until S3

`StubCleanupViews` returns the goldens' values, picking by state. It reads only the person's own settings, whether a model is set up and the row's state. A ready row shows kept-raw when `KeptRawCount > 0` and vocabulary-changed when `RerunRequested` is true (a stand-in; the real rule is above). The real views replace it and keep `CleanupContractTests`.
