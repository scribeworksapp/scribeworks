using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>A model as the browser and phone name it: a provider and the model id on it.</summary>
public record ModelRefView([property: JsonRequired] Guid ProviderId, string ModelId);
