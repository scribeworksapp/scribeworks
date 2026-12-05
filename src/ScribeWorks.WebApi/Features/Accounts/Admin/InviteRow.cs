namespace ScribeWorks.WebApi.Features.Accounts.Admin;

// One open invite in the People list (C3, people.json). ExpiresLabel is formatted by the server.
public sealed record InviteRow(Guid Id, string Email, string Role, string ExpiresLabel);
