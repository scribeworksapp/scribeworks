using ScribeWorks.WebApi.Features.Vocabulary.Contracts;

namespace ScribeWorks.WebApi.Features.Vocabulary;

// C-V1 to C-V4 and C-V7. Every method is reached after VocabularyGuards has checked the caller and the request, so an
// implementation may assume a valid list ("mine" or "server"), a permitted caller and recordings that are the caller's.
public interface IVocabularyService
{
    Task<VocabularyPageView> GetPageAsync(string list, string? query, int skip);

    Task<AddTermResult> AddAsync(AddTermRequest request);

    Task<TermRowView> UpdateAsync(Guid id, UpdateTermRequest request);

    Task DeleteAsync(Guid id);

    Task<AffectedView> AffectedAsync(IReadOnlyList<string> heard, Guid? exclude);

    Task<RecleanResult> RecleanAsync(IReadOnlyList<Guid> recordingIds);

    Task<PhoneVocabularyView> PhoneAsync();
}
