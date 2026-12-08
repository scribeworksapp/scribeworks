namespace ScribeWorks.WebApi.Features.Ai.Routing;

// One model of one provider.
public sealed record ModelRef(Guid ProviderId, string ModelId);
