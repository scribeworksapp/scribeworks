using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

/// <summary>Going back to My recordings only (W8). RemoveNames also takes the person's name off the recordings where their voice was matched.</summary>
public record OwnOnlyRequest([property: JsonRequired] bool RemoveNames);
