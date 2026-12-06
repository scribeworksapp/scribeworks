# Vocabulary and clean-up settings contracts (SCR-4)

Golden JSON for the vocabulary pages (C-V1 to C-V7) and the clean-up settings page (C-S1, in `../cleanup-settings/`). The server's contract tests (`ContractShape.AssertMatches`) and the web and phone mocks compare payloads with these files by key set and JSON value kind, never by value. A null in a golden matches null or any kind, so a nullable field is null in the file (`note` is null in every row for that reason).

JSON is camelCase. Enums are lower-camel strings (`mine`, `server`, `addsHeardAs`, `notSetUp`). Every label is formatted by the server. Errors use `{ "error", "field"? }`; `field` names the request field a 400 is about and is left out otherwise.

## Files

| File | Contract | Served by |
|---|---|---|
| `page-mine.json`, `page-server-member.json`, `page-server-admin.json` | C-V1 `GET /api/vocabulary?list=mine\|server&q=&skip=` | S4 |
| `add-request.json`, `add-result.json` | C-V2 `POST /api/vocabulary` (201) | S4 |
| `update-request.json`, `term-row.json` | C-V2 `PUT /api/vocabulary/{id}` | S4 |
| (none) | C-V2 `DELETE /api/vocabulary/{id}` (204) | S4 |
| `affected.json` | C-V3 `GET /api/vocabulary/affected?heard=&heard=&exclude=` | S4 |
| `reclean-request.json`, `reclean.json` | C-V4 `POST /api/vocabulary/reclean` (202) | S4 |
| `import-request.json`, `import-preview.json`, `import-result.json` | C-V5 `POST /api/vocabulary/import/preview` and `/import` | S5 |
| `export.csv` | C-V6 `GET /api/vocabulary/export?list=` (`text/csv`) | S5 |
| `phone.json` | C-V7 `GET /api/vocabulary/phone` | S4 |
| `error-forbidden.json`, `error-field.json`, `error-not-found.json` | error bodies | `VocabularyGuards` |
| `../cleanup-settings/member.json`, `admin.json`, `not-set-up.json`, `request.json`, `error-field.json` | C-S1 `GET` and `PUT /api/settings/cleanup` | S5 |

`not-set-up.json` is the view when the server has no AI model; the stub always answers `working`, so only the round trip tests cover it.

## Guards (real now, kept in wave 1)

`VocabularyGuards` runs before the service, so a real service never sees a bad request.

- 403 when a non-admin writes the server list: add, change, delete, import preview, import.
- 404 for a word that doesn't exist, or is another person's, and for a recording that isn't the caller's (add's `cleanUpRecordingIds`, reclean's `recordingIds`).
- 400 with `field`: `list` (not `mine` or `server`), `writeAs` (blank, over 200 characters), `heardAs` (over 20 forms, a blank or long form), `note` (over 500), `source` (not `typed`, `transcript` or `csv`), `heard` (no form given on affected), `recordingIds` (empty), `csv` (empty, over 1 MB, or over 5,000 rows after the header).
- `CleanupSettingsGuards` (clean-up settings): 400 for `openIn` not `clean` or `raw`, and `defaultMode` not `verbatim`, `light` or `polished`.

## Field to source

C-V1 and C-V2 `TermRowView`:

| Field | Source |
|---|---|
| `id`, `writeAs`, `note` | `VocabularyTerm` |
| `heardAs` | `VocabularyHeardAs.Text`, in the order added |
| `appliedLabel` | `VocabularyApplication`: sum of `Count` and the number of recordings, as "21 in 9 recordings"; "0" with none |
| `lastAppliedLabel` | latest `VocabularyApplication.LastAppliedAt`, as a day label; an em dash with none |
| `addedLabel` | `VocabularyTerm.AddedAt` and `Source`, as "12 Nov · from a transcript", "20 Nov · typed", "3 Nov · CSV" |
| `addedByLabel` | `AddedByUserId`: "You" for the caller, else the person's name |
| `flags` | `commonWord`: any heard-as form is in `CommonWords`. `overridesServer`: `MergedTerm.OverridesServer`. `spellingOnly`: no heard-as form |
| `cleaningCount` | `CleanTranscript` rows in Queued or Running whose `TriggerTermId` is this term |

C-V1 page: `canEditServer` is the caller's `User.IsAdmin`; `counts` are the number of terms in each list; `total` is the size of the asked list after `q`; `moreLabel` is "Showing 25 of 41" and is always set. The stub returns the first golden rows and ignores `q` and `skip`.

C-V2 add: `toastLabel` is "kubectl added. 5 recordings are being cleaned up again. Phones get it on their next sync." `cleaningCount` is how many clean-ups the add queued, through `ICleanupQueue` with `Reason` VocabularyChange and `TriggerTermId`.

C-V3 `AffectedView`: `AffectedRecordings.ForUserAsync(userId, forms, exclude)`; `label` reads "4 other recordings say “cube control”".

C-V4: `queued` counts recordings queued; a recording already Queued or Running is not queued twice.

C-V5 import: rows come from the CSV with columns `write_as,heard_as,note`; several forms in one cell are joined by `|`. `rowNumber` is the line number in the file, the header being line 1. `outcome` is `new`, `addsHeardAs`, `skipped` (already there) or `problem`; `outcomeLabel` is the words shown. `importCount` is the number of rows that will change something. The import itself writes through `VocabularyWriter`, and `affected` is `AffectedRecordings` over every new form. Nothing is cleaned up again until the person chooses to.

C-V6 export: `write_as,heard_as,note`, forms joined by `|`, one line per term of the asked list, a trailing newline, fields with commas, quotes or newlines in double quotes. The contract test compares the whole file, so S5 arranges the three golden terms (kubectl, MinIO, Grafana Loki) for the test caller before it checks.

C-V7 `PhoneVocabularyView`: `stamp` changes whenever the merged list does (the newest `AddedAt` or change time, as UTC ISO 8601). `hotwords` holds the `writeAs` of the merged list, at most 500, yours first. `counts` come from `IVocabularyResolver.ForUserAsync`. `rows`: `note` is the term's `Note` (null when none; the phone sends it back on edit), `list` is `mine` or `server`, `locked` is true for server words, `overridesServer` from `MergedTerm`, `appliedLabel` like "38×", `isNew` is true for words added since the person's last request.

C-S1 `CleanupSettingsView`:

| Field | Source |
|---|---|
| `autoCleanUp`, `openIn`, `defaultMode` | `User.CleanupAuto`, `CleanupOpenIn`, `CleanupDefaultMode` (lower-camel) |
| `modes` | fixed list: verbatim, light, polished, with the description and example text of mock-up W11 |
| `rawExample` | fixed text of W11 |
| `model.state` | `working` when `ILlmSettings.GetAsync` has an endpoint, else `notSetUp` |
| `model.label`, `model.address` | the model name and the endpoint's host and port; null address when not set up |
| `model.canEdit` | the caller's `User.IsAdmin` |
| `privacyNote` | fixed text of W11 |

`PUT` takes `{ autoCleanUp?, openIn?, defaultMode? }`, changes only the fields sent, and returns the view.
