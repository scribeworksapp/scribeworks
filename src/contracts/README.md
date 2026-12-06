# Contracts

Golden JSON for the shapes that cross a task boundary in ScribeWorks v1 (recording upload and web views, identity, device sign-in, people admin). The backend shape test (`ContractShape.AssertMatches` in `ScribeWorks.WebApi.Tests/Contracts`) and each reader's own tests (the SPA and the phone) compare real or mocked payloads against these files by key set and JSON value kind, never by value. A golden file changes only with the contract's owner; readers build mocks from these shapes.

SCR-8's contracts C1–C5 live here too: sign-up settings and auth options (`identity/auth-options.json`), invites (`admin/invites-created.json`, `admin/invite-link.json`, `invites/invite.json`), people admin v2 (`identity/people.json`, which replaces SCR-2's rows/state/isAdmin shape with `signup`/`counts`/`people`/`invites`), recordings visibility and sharing (`recordings/`, `sharing/`).

`speakers/` holds the shapes SCR-5 adds (speaker identification). The `recording-page-*.json` files are the recording view in each speakers state (done, running, failed, needs audio, one speaker, many speakers); the request files and `speaker-names.json` are the speaker commands. A null in a golden file matches null or any kind, so a field that can be null is filled in the file where it shows the shape. `recordings/recording-page.json` carries the same new keys with state `none`.
 The shape check compares every array element with the first, so the first element of a list is the one where a nullable field (such as a speaker's `name`) is null; it is not a rule about order.

The goldens in `summaries/` are SCR-3's (summary card, summarise and edit requests, history, the C3 `summary.md` and the 404/400 replies). The card goldens are one per distinct state shape: a null in a golden matches any value, so `summary-card-none.json` (mostly nulls) matches every card, and `recording-page.json` uses it for its `summary` field; the fuller cards pin down the fields a state fills in.

`cleanup/` holds SCR-4's clean-up shapes (C-CL1 to C-CL5): the `CleanupView` in each state, the Changes view, the C-CL4 request and the error replies, with `cleanup/README.md` mapping every field to its source. `cleanup/cleanup-page.json` is the shape every `recording-page*.json` embeds as `cleanup`.

`vocabulary/` holds SCR-4's vocabulary shapes (C-V1 to C-V7), and `cleanup-settings/` its per-person clean-up settings (C-S1). Both are owned by the vocabulary and settings contracts task.
`agents/` holds the shapes SCR-7 adds (agent access over MCP): Settings › Agents pages and activity (`agents-page*.json`, `activity-page.json`, `admin-agents-request.json`), the consent screen in each state (`consent-*.json`) and its decision, and the error bodies.

`mcp/` holds the MCP tools' shapes (SCR-7): `tools-list.json` (every tool's name, description and input schema, compared whole), one result golden per tool, the empty list with its hint, the clean transcript with its note, and the refusals (`error-*.json`; the two tool errors are `isError` results, `error-agents-off.json` is the HTTP 403 body).
