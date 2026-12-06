namespace ScribeWorks.WebApi.Features.Vocabulary.Contracts;

public sealed record ImportResultView(int Added, int AddedHeardAs, AffectedView Affected);
