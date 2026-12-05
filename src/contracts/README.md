# Contracts

Golden JSON for the shapes that cross a task boundary in ScribeWorks v1 (recording upload and web views, identity, device sign-in, people admin). The backend shape test (`ContractShape.AssertMatches` in `ScribeWorks.WebApi.Tests/Contracts`) and each reader's own tests (the SPA and the phone) compare real or mocked payloads against these files by key set and JSON value kind, never by value. A golden file changes only with the contract's owner; readers build mocks from these shapes.

SCR-8's contracts C1–C5 live here too: sign-up settings and auth options (`identity/auth-options.json`), invites (`admin/invites-created.json`, `admin/invite-link.json`, `invites/invite.json`), people admin v2 (`identity/people.json`, which replaces SCR-2's rows/state/isAdmin shape with `signup`/`counts`/`people`/`invites`), recordings visibility and sharing (`recordings/`, `sharing/`).
