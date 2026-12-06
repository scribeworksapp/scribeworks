namespace ScribeWorks.WebApi.Features.Agents.Consent.Views;

// GET /api/oauth/consent/{requestId} (consent-*.json, one per state). ClientName, ClientSite and ReturnsTo are null only in gone;
// SignedInAs is set in ready and waiting; DeniedUrl in waiting and agentsOff; SignInUrl in signIn.
public sealed record ConsentView(
    ConsentState State,
    string? ClientName,
    string? ClientSite,
    string? ReturnsTo,
    bool RenameRequested,
    string? SignInUrl,
    SignedInAsView? SignedInAs,
    string? DeniedUrl);
