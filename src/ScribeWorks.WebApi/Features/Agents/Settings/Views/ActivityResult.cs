using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Agents.Settings.Views;

// How an agent's call ended, as the activity log shows it.
[JsonConverter(typeof(JsonStringEnumConverter<ActivityResult>))]
public enum ActivityResult
{
    [JsonStringEnumMemberName("ok")]
    Ok,

    [JsonStringEnumMemberName("notAllowed")]
    NotAllowed,

    [JsonStringEnumMemberName("notFound")]
    NotFound,

    [JsonStringEnumMemberName("failed")]
    Failed,
}
