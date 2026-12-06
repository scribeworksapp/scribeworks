namespace ScribeWorks.WebApi.Features.Accounts.Admin;

// GET /api/admin/people (C3, people.json): the sign-up mode, the counts for the filter chips, everyone who has signed in
// (waiting first) and the open invites.
public sealed record PeopleView(SignUpView Signup, PeopleCounts Counts, IReadOnlyList<PersonRow> People, IReadOnlyList<InviteRow> Invites);
