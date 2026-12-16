using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Setup;

// Reason is "not_google" whenever sign-in isn't Google, "environment" when both variables set sign-up, "configured" when an admin
// saved sign-up settings, and null while it shows.
public sealed record WhoCanJoinStepView(bool Show, [param: PhoneValues("not_google", "environment", "configured")] string? Reason);
