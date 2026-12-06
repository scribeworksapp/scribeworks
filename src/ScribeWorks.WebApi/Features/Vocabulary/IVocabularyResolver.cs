namespace ScribeWorks.WebApi.Features.Vocabulary;

/// <summary>Merges a person's vocabulary with the server's.</summary>
public interface IVocabularyResolver
{
    Task<MergedVocabulary> ForUserAsync(Guid userId, CancellationToken cancellationToken = default);
}
