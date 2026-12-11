using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

/// <summary>
/// The admin's change. Which fields are set says what it does: turn on (enabled, policyUrl, checklist, unusedMonths), turn off
/// (enabled false, confirm "DELETE"), change the months, or a new policy URL while on (policyUrl, checklist). Unset fields are left
/// out of the JSON.
/// </summary>
public record AdminVoiceRequest(
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? Enabled,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? PolicyUrl,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? Checklist,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? UnusedMonths,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Confirm);
