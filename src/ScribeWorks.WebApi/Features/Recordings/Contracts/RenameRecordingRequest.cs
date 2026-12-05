using System.ComponentModel.DataAnnotations;

namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>PATCH /api/recordings/{id} (C2).</summary>
public record RenameRecordingRequest([property: Required, StringLength(200, MinimumLength = 1)] string Title);
