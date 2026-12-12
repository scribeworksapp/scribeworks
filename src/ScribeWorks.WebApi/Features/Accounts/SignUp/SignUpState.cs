namespace ScribeWorks.WebApi.Features.Accounts.SignUp;

// What sign-up is now, and which parts the environment locks. Saved is true once an admin has saved either part.
public sealed record SignUpState(string Mode, IReadOnlyList<string> AllowedDomains, bool ModeLocked, bool DomainsLocked, bool Saved);
