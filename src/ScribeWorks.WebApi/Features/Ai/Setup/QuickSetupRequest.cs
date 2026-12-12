using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Ai.Setup;

// POST /api/settings/ai/quick-setup (K6, ai/quick-setup-request.json). Kind is "openrouter" (with ApiKey) or "local" (with BaseUrl, a
// model server the admin runs). DenyDataCollection is the privacy switch.
public sealed record QuickSetupRequest(string? Kind, string? ApiKey, string? BaseUrl, [property: JsonRequired] bool DenyDataCollection);
