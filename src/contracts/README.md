# Contracts

Golden JSON for the shapes that cross a task boundary in ScribeWorks v1 (recording upload and web views, identity, device sign-in, people admin). The backend shape test (`ContractShape.AssertMatches` in `ScribeWorks.WebApi.Tests/Contracts`) and each reader's own tests (the SPA and the phone) compare real or mocked payloads against these files by key set and JSON value kind, never by value. A golden file changes only with the contract's owner; readers build mocks from these shapes.
