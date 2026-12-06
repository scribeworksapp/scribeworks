using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Agents.Consent.Views;

// POST /api/oauth/consent/{requestId} (consent-decision-request.json). Rename is whether the Rename row was left ticked; a deny
// leaves it out.
public sealed record ConsentDecisionRequest([property: JsonRequired] bool Allow, bool? Rename);
