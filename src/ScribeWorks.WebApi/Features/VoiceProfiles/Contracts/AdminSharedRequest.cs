using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

/// <summary>
/// The admin's change to shared matching. Which fields are set says what it does: turn on (enabled, places, checklist), turn off
/// (enabled false), or change the places while on (places). Unset fields are left out of the JSON.
/// </summary>
public record AdminSharedRequest(
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? Enabled,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Places,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? Checklist);
