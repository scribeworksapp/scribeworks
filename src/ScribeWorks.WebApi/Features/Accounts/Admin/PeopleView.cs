namespace ScribeWorks.WebApi.Features.Accounts.Admin;

// GET /api/admin/people (C5, people.json): everyone who has signed in, pending first.
public sealed record PeopleView(IReadOnlyList<PersonRow> Rows);
