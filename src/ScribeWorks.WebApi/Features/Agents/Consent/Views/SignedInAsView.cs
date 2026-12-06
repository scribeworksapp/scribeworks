namespace ScribeWorks.WebApi.Features.Agents.Consent.Views;

// Who the consent screen says is signing in: set in ready and waiting.
public sealed record SignedInAsView(string Name, string Email, string? PhotoUrl);
