using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Agents.Settings.Views;

// PUT /api/admin/agents (admin-agents-request.json): the server-wide switch for agent access.
public sealed record SetAgentsEnabledRequest([property: JsonRequired] bool Enabled);
