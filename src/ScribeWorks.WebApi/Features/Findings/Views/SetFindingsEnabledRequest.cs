using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Findings.Views;

// PUT /api/admin/findings (findings/admin-request.json).
public sealed record SetFindingsEnabledRequest([property: JsonRequired] bool Enabled);
