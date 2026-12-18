#pragma warning disable S1135 // The brief asks for plain TODO comments on temporary behaviour.
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Transcription.Admin.Cloud;
using ScribeWorks.WebApi.Features.Transcription.Contracts;

namespace ScribeWorks.WebApi.Features.Transcription.Admin;

// TODO: S-admin-local replaces this with the real page: stored switch, offers, model places and memory. Until then it answers the golden's local side
// and splices in the cloud side from ICloudSpeechAdmin, so the cloud writes show their own changes.
[RegisterPerRequest(For = typeof(ITranscriptionAdmin))]
public class TranscriptionAdminStandIn(ICloudSpeechAdmin cloud) : ITranscriptionAdmin
{
    public async Task<TranscriptionAdminView> PageAsync() => new(
        true,
        "People see a Transcribe on the server choice on their phones.",
        new TranscriptionStatsView(1, 2, "14 recordings · 9 h 20 min of audio", 0),
        [
            Row("whisper-large-v3-turbo-int8", "Whisper large-v3-turbo · int8", "99 languages", "1.0 GB", "2.5 GB", "on_instance", null, true, true),
            Row("cohere-transcribe-v1-int8", "Cohere Transcribe · int8", "14 languages", "2.1 GB", "4 GB", "downloading", 35, false, false),
            Row("parakeet-tdt-0.6b-v3-int8", "Parakeet TDT 0.6B v3 · int8", "25 European languages", "0.7 GB", "1.2 GB", "in_bucket", null, false, false),
            Row("whisper-large-v3-int8", "Whisper large-v3 · int8", "99 languages", "1.7 GB", "3.5 GB", "not_downloaded", null, false, false),
        ],
        "8 GB on this server",
        "2 instances share the model bucket",
        "Models are kept in the S3 bucket and on each instance",
        null,
        await cloud.AllowedAsync(),
        "Meeting audio is sent to the provider you add. Each person agrees once per provider.",
        await cloud.RowsAsync(),
        await cloud.ProvidersAsync(),
        "local/whisper-large-v3-turbo-int8");

    public Task SetEnabledAsync(bool enabled) => Task.CompletedTask;

    public Task StartDownloadAsync(string id) => Task.CompletedTask;

    public Task RemoveLocalAsync(string id) => Task.CompletedTask;

    public Task OfferAsync(string modelRef, bool offered) => Task.CompletedTask;

    public Task SetDefaultAsync(string modelRef) => Task.CompletedTask;

    private static LocalModelRowView Row(string id, string name, string languages, string size, string needs, string place, int? progress, bool offered, bool isDefault)
        => new("local/" + id, id, name, languages, size, needs, place, progress, offered, isDefault, place is "on_instance" or "in_bucket" or "not_downloaded", null);
}
