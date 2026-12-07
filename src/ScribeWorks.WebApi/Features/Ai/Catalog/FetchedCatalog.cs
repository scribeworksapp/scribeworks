namespace ScribeWorks.WebApi.Features.Ai.Catalog;

// What a provider listed. ZdrModelIds is null when the provider has no Zero Data Retention list, or the list could not be read:
// the stored HasZdrHost values are then left as they are. ServerLabel ("Ollama 0.9") is null when discovery did not run.
public sealed record FetchedCatalog(IReadOnlyList<FetchedModel> Models, IReadOnlySet<string>? ZdrModelIds, string? ServerLabel);
