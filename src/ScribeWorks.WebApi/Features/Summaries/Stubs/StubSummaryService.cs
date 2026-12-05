using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Summaries.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Summaries.Stubs;

#pragma warning disable S1135
// TODO: replaced by the real service, which queues jobs, saves edits and versions, and renders downloads.
// It only checks that the recording is the caller's, then answers with the card the views give and no versions.
#pragma warning restore S1135
[RegisterPerRequest(For = typeof(ISummaryService))]
public class StubSummaryService(AppDbContext db, ICurrentUser currentUser, ISummaryViews views) : ISummaryService
{
    public async Task<SummaryCardView> GetAsync(Guid recordingId)
    {
        await EnsureRecordingAsync(recordingId);
        return await views.CardAsync(recordingId);
    }

    public async Task<SummaryCardView> SummariseAsync(Guid recordingId, Guid? templateId)
    {
        await EnsureRecordingAsync(recordingId);
        return await views.CardAsync(recordingId);
    }

    public async Task<SummaryCardView> EditAsync(Guid recordingId, string markdown)
    {
        await EnsureRecordingAsync(recordingId);
        if (string.IsNullOrWhiteSpace(markdown))
        {
            throw new BadRequestException("The summary cannot be blank.");
        }

        return await views.CardAsync(recordingId);
    }

    public async Task<SummaryVersionsView> VersionsAsync(Guid recordingId)
    {
        await EnsureRecordingAsync(recordingId);
        return new SummaryVersionsView([]);
    }

    public async Task<SummaryCardView> RestoreAsync(Guid recordingId, int number)
    {
        await EnsureRecordingAsync(recordingId);
        throw new NotFoundException("Version not found.");
    }

    public async Task<SummaryFile> DownloadAsync(Guid recordingId, string format)
    {
        await EnsureRecordingAsync(recordingId);
        if (format is not ("md" or "txt" or "both"))
        {
            throw new BadRequestException("Format must be md, txt or both.");
        }

        throw new NotFoundException("This recording has no summary yet.");
    }

    private async Task EnsureRecordingAsync(Guid recordingId)
    {
        var userId = currentUser.Id ?? throw new InvalidOperationException("A summary is always reached by a signed-in person.");
        if (!await db.Recordings.AsNoTracking().AnyAsync(r => r.Id == recordingId && r.UserId == userId && r.DeletedAt == null))
        {
            throw new NotFoundException("Recording not found.");
        }
    }
}
