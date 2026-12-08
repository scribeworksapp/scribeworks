using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>POST /api/settings/ai/models/test (L4).</summary>
public record ModelTestRequest(ModelRefView Model, string Task, [property: JsonRequired] Guid RecordingId);
