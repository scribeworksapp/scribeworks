namespace ScribeWorks.WebApi.Features.Ai.Setup;

// A model picked for one task, with the label the phone shows.
public sealed record QuickSetupPickView(Guid ProviderId, string ModelId, string Label);
