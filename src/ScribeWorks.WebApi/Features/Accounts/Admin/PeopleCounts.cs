namespace ScribeWorks.WebApi.Features.Accounts.Admin;

// The numbers on the People filter chips (C3). All, Waiting and Admins count people; Invited counts open invites.
public sealed record PeopleCounts(int All, int Waiting, int Invited, int Admins);
