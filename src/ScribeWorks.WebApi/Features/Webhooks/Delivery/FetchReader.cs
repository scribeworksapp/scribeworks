using Agoda.IoC.Core;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// Answers a fetch link: the transcript as JSON, or the audio bytes. Anything that isn't a good link to a recording that is
// still there and still sent to webhooks is the same 404, and the reply never says why. A link an agent was given (get_audio_link)
// is for audio of a recording its person owns, so it skips the webhook opt-out and needs only that the recording is not deleted.
public interface IFetchReader
{
    Task<IActionResult> OpenAsync(string token, CancellationToken cancellationToken = default);
}

[RegisterPerRequest(For = typeof(IFetchReader))]
public sealed class FetchReader(AppDbContext db, IFetchLinks links, IBlobStore blobs) : IFetchReader
{
    private const string NOT_FOUND = "Link not found.";

    public async Task<IActionResult> OpenAsync(string token, CancellationToken cancellationToken = default)
    {
        var target = links.Read(token) ?? throw new NotFoundException(NOT_FOUND);
        var recording = await db.Recordings.AsNoTracking()
            .SingleOrDefaultAsync(r => r.Id == target.RecordingId && r.DeletedAt == null && (target.ForAgent || r.SendToWebhooks), cancellationToken)
            ?? throw new NotFoundException(NOT_FOUND);

        if (target.Kind == FetchLinks.AUDIO)
        {
            // The audio link goes out with the recording before any audio exists, so it answers 404 until the audio arrives.
            if (recording.AudioBlobKey == null)
            {
                throw new NotFoundException(NOT_FOUND);
            }

            var content = await blobs.OpenReadAsync(recording.AudioBlobKey, cancellationToken);
            if (content is null)
            {
                throw new NotFoundException(NOT_FOUND);
            }

            try
            {
                return new FileStreamResult(content.Content, recording.AudioContentType!)
                {
                    LastModified = content.LastModified,
                    EnableRangeProcessing = true,
                };
            }
            catch
            {
                await content.DisposeAsync();
                throw;
            }
        }

        var segments = await db.RecordingSegments.AsNoTracking().Where(s => s.RecordingId == recording.Id).OrderBy(s => s.Index).ToListAsync(cancellationToken);
        return new OkObjectResult(new FetchedTranscript(
            recording.Id,
            recording.Language,
            recording.Words,
            "text",
            PayloadParts.TextOf(segments),
            [.. segments.Select(s => new FetchedSegment(s.StartMs, s.EndMs, s.Text))]));
    }
}
