using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Cleanup;

// The checks every clean-up request starts with, shared by the stub and the real service: the recording is the caller's (404), a mode and
// a part are ones that exist (400 with the field), and a model is set up (409).
[RegisterPerRequest]
public sealed class CleanupGuards(AppDbContext db, ICurrentUser currentUser, ILlmRouter router)
{
    public async Task<Recording> OwnedRecordingAsync(Guid recordingId)
    {
        var userId = currentUser.Id ?? throw new NotFoundException("Recording not found.");
        return await db.Recordings.AsNoTracking().SingleOrDefaultAsync(r => r.Id == recordingId && r.UserId == userId && r.DeletedAt == null)
            ?? throw new NotFoundException("Recording not found.");
    }

    /// <summary>The mode asked for, or null for the caller's default. An unknown mode is a 400 on "mode".</summary>
    public static CleanupMode? Mode(string? id)
        => id == null ? null : CleanupNames.ParseMode(id) ?? throw new BadRequestException("Mode must be verbatim, light or polished.", "mode");

    /// <summary>A part to retry must be one that failed in the stored run. Anything else is a 400 on "partIndex".</summary>
    public async Task PartAsync(Guid recordingId, int? partIndex)
    {
        if (partIndex == null)
        {
            return;
        }

        var row = await db.CleanTranscripts.AsNoTracking().SingleOrDefaultAsync(t => t.RecordingId == recordingId);
        if (row == null || row.FailedParts.All(p => p.PartIndex != partIndex))
        {
            throw new BadRequestException("That part didn't fail, so there is nothing to retry.", "partIndex");
        }
    }

    /// <summary>Clean-up needs the server's AI model; without one it is a 409.</summary>
    public async Task ModelAsync()
    {
        if (await router.RouteAsync(LlmTask.Cleanup, null, CancellationToken.None) == null)
        {
            throw new ConflictException("Clean-up isn't set up on this server. An admin can add an AI model in Settings.");
        }
    }
}
