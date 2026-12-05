using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Speakers.Contracts;

/// <summary>POST /api/recordings/{id}/speakers/identify (K3). KeepFixes keeps names and hand fixes; ExpectedSpeakers (1 to 50) is optional.</summary>
public record IdentifyRequest(
    [property: JsonRequired] bool KeepFixes,
    [param: Range(1, 50)] int? ExpectedSpeakers);
