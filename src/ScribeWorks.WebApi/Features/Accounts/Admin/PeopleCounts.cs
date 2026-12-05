namespace ScribeWorks.WebApi.Features.Accounts.Admin;

// The numbers on the People filter chips (C3). All counts people, not invites.
public sealed record PeopleCounts(int All, int Waiting, int Invited, int Admins);
