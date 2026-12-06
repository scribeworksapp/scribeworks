using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Agents.Settings.Views;

// Whether a connection can still refresh its sign-in (S13: "Sign-in expired").
[JsonConverter(typeof(JsonStringEnumConverter<AgentStatus>))]
public enum AgentStatus
{
    [JsonStringEnumMemberName("active")]
    Active,

    [JsonStringEnumMemberName("expired")]
    Expired,
}
