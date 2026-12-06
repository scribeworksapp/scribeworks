using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Agents.Consent.Views;

// Which consent screen the browser shows (S9–S12 and W8).
[JsonConverter(typeof(JsonStringEnumConverter<ConsentState>))]
public enum ConsentState
{
    [JsonStringEnumMemberName("ready")]
    Ready,

    [JsonStringEnumMemberName("signIn")]
    SignIn,

    [JsonStringEnumMemberName("waiting")]
    Waiting,

    [JsonStringEnumMemberName("agentsOff")]
    AgentsOff,

    [JsonStringEnumMemberName("gone")]
    Gone,
}
