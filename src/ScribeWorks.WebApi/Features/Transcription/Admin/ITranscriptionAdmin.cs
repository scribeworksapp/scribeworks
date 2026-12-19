using ScribeWorks.WebApi.Features.Transcription.Contracts;

namespace ScribeWorks.WebApi.Features.Transcription.Admin;

// Settings › Transcription, local side (K7). Every write answers with the whole page, read through PageAsync.
public interface ITranscriptionAdmin
{
    Task<TranscriptionAdminView> PageAsync();

    Task SetEnabledAsync(bool enabled);

    // Starts the download in the background.
    Task StartDownloadAsync(string id);

    // 409 model_in_use while a job runs the model.
    Task RemoveLocalAsync(string id);

    // 409 not_downloaded for a local model that isn't on the instance or in the bucket; 409 too_big when greyed.
    Task OfferAsync(string modelRef, bool offered);

    // The model must be offered.
    Task SetDefaultAsync(string modelRef);
}
