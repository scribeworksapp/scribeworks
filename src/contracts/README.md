# Contracts

Golden JSON for the shapes that cross a task boundary in ScribeWorks v1 (recording upload and web views, identity, device sign-in, people admin). The backend shape test (`ContractShape.AssertMatches` in `ScribeWorks.WebApi.Tests/Contracts`) and each reader's own tests (the SPA and the phone) compare real or mocked payloads against these files by key set and JSON value kind, never by value. A golden file changes only with the contract's owner; readers build mocks from these shapes.

The goldens in `summaries/` are SCR-3's (summary card, summarise and edit requests, history, the C3 `summary.md` and the 404/400 replies). The card goldens are one per distinct state shape: a null in a golden matches any value, so `summary-card-none.json` (mostly nulls) matches every card, and `recording-page.json` uses it for its `summary` field; the fuller cards pin down the fields a state fills in.
