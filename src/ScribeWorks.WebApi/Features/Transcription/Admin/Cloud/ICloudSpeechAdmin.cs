using ScribeWorks.WebApi.Features.Transcription.Contracts;

namespace ScribeWorks.WebApi.Features.Transcription.Admin.Cloud;

// Settings › Transcription, hosted side (K7). The page reads RowsAsync, AllowedAsync and ProvidersAsync; the controller ends every write with the page.
public interface ICloudSpeechAdmin
{
    Task<IReadOnlyList<CloudModelRowView>> RowsAsync();

    Task<bool> AllowedAsync();

    Task<IReadOnlyList<SpeechProviderView>> ProvidersAsync();

    Task SetAllowedAsync(bool allowed);

    Task<IReadOnlyList<AvailableCloudModelView>> AvailableAsync(Guid providerId);

    Task AddAsync(Guid providerId, string modelId);

    // Soft delete.
    Task RemoveAsync(string modelRef);
}
