using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

// Where a person has been named in colleagues' recordings.
public interface ISharedNames
{
    // The count and the recordings the person can open; null when the count is 0.
    Task<SharedNamedView?> NamedAsync(Guid userId);

    // Clears the name and the match on every live speaker matched to this person in a colleague's recording, and tells those owners.
    Task RemoveAsync(Guid userId);
}
