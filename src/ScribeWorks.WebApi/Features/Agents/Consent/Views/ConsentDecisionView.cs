namespace ScribeWorks.WebApi.Features.Agents.Consent.Views;

// Where the browser goes next (consent-decision.json): the client's redirect URI with a code and state, or with error=access_denied.
public sealed record ConsentDecisionView(string RedirectUrl);
