using System.ComponentModel.DataAnnotations;

namespace ScribeWorks.WebApi.Features.Speakers.Contracts;

/// <summary>PATCH /api/recordings/{id}/speakers/{speakerId} (K3). A null name goes back to "Speaker N".</summary>
public record RenameSpeakerRequest([param: StringLength(100, MinimumLength = 1)] string? Name);
