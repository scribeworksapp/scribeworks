using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Transcription.Requests;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Recordings;

[Route("api/recordings")]
public class RecordingsController(IRecordingService recordings, IRecordingList list, ITranscriptReplace replace, IServerTranscriptionRequests serverTranscription) : ApiControllerBase
{
    private const long MAX_AUDIO_BYTES = 500L * 1024 * 1024;

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpPost]
    [ProducesResponseType<CreateRecordingResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<CreateRecordingResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    public async Task<ObjectResult> Create(CreateRecordingRequest request) => Reply(await recordings.CreateAsync(request));

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpPut("{id:guid}/transcript")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<NoContentResult> ReplaceTranscript(Guid id, ReplaceTranscriptRequest request) => NoContentAfter(replace.ReplaceAsync(id, request));

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpPost("{id:guid}/transcription")]
    [ProducesResponseType<TranscriptionStatusView>(StatusCodes.Status202Accepted)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<ObjectResult> TranscribeOnServer(Guid id, TranscribeOnServerRequest request)
        => StatusCode(StatusCodes.Status202Accepted, await serverTranscription.RequestAsync(id, request.Model));

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [StreamedBody("audio/mp4", "audio/ogg", "audio/mpeg", "audio/wav")]
    [HttpPut("{id:guid}/audio")]
    [RequestSizeLimit(MAX_AUDIO_BYTES)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status415UnsupportedMediaType)]
    public Task<NoContentResult> PutAudio(Guid id, CancellationToken cancellationToken)
        => NoContentAfter(recordings.PutAudioAsync(id, Request.ContentType, Request.Body, cancellationToken));

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpGet]
    [ProducesResponseType<RecordingsPageView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    public Task<RecordingsPageView> List(string? q, string? source, string? owner, string? summary, string? tag) => list.ListAsync(q, source, owner, summary, tag);

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpGet("{id:guid}")]
    [ProducesResponseType<RecordingPageView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<RecordingPageView> Get(Guid id) => recordings.GetAsync(id);

    [HttpPatch("{id:guid}")]
    [ProducesResponseType<RecordingPageView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<RecordingPageView> Rename(Guid id, RenameRecordingRequest request) => recordings.RenameAsync(id, request.Title);

    [HttpPost("{id:guid}/hide")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<NoContentResult> Hide(Guid id) => NoContentAfter(recordings.HideAsync(id));

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpGet("{id:guid}/audio")]
    [Produces("audio/mp4", "audio/ogg", "audio/mpeg", "audio/wav")]
    [ProducesResponseType<FileResult>(StatusCodes.Status200OK)]
    [ProducesResponseType<FileResult>(StatusCodes.Status206PartialContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<FileStreamResult> GetAudio(Guid id, int download = 0, CancellationToken cancellationToken = default)
    {
        var audio = await recordings.GetAudioAsync(id, download == 1, cancellationToken);
        try
        {
            return new FileStreamResult(audio.Content.Content, audio.ContentType)
            {
                FileDownloadName = audio.DownloadName,
                LastModified = audio.Content.LastModified,
                EnableRangeProcessing = true,
            };
        }
        catch
        {
            await audio.Content.DisposeAsync();
            throw;
        }
    }

    private static ObjectResult Reply(CreateRecordingResult result) => new(result.Response) { StatusCode = result.StatusCode };
}
