using ScribeWorks.WebApi.Features.Ai.Routing;

namespace ScribeWorks.WebApi.Features.Ai.Data;

// The model and optional fallback of one task (D4, D6). Keyed by task. A null model means the task uses the Default's.
public class LlmTaskSetting
{
    public LlmTask Task { get; set; }

    public Guid? ProviderId { get; set; }

    public string? ModelId { get; set; }

    public Guid? FallbackProviderId { get; set; }

    public string? FallbackModelId { get; set; }
}
