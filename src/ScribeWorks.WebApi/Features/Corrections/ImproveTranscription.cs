using System.Globalization;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Corrections;

[RegisterPerRequest(For = typeof(IImproveTranscription))]
public class ImproveTranscription(AppDbContext db, ICurrentUser currentUser, TimeProvider clock) : IImproveTranscription
{
    public const string NO_AUDIO_ON_SERVER = "no_audio_on_server";
    public const string IMPROVE_TRANSCRIPTION_OFF = "improve_transcription_off";

    private const string NEEDS_AUDIO = "None of your recordings has audio here. On your phone, turn on Upload audio in Settings › Processing & upload.";

    public async Task<ImproveTranscriptionView> ViewAsync()
    {
        var user = await db.Users.AsNoTracking().SingleAsync(u => u.Id == UserId);
        var enabled = await IsEnabledAsync();
        var canJoin = enabled && await HasAudioAsync();
        return new ImproveTranscriptionView(
            enabled,
            user.ImproveTranscriptionSince != null,
            user.ImproveTranscriptionSince is { } since ? string.Create(CultureInfo.InvariantCulture, $"On since {since.UtcDateTime:d MMM yyyy}") : null,
            canJoin,
            enabled && !canJoin ? NEEDS_AUDIO : null);
    }

    public async Task<ImproveTranscriptionView> SetAsync(bool joined)
    {
        var user = await db.Users.SingleAsync(u => u.Id == UserId);
        if (joined && user.ImproveTranscriptionSince == null)
        {
            if (!await IsEnabledAsync())
            {
                throw new ConflictException(IMPROVE_TRANSCRIPTION_OFF);
            }

            if (!await HasAudioAsync())
            {
                throw new ConflictException(NO_AUDIO_ON_SERVER);
            }

            user.ImproveTranscriptionSince = clock.GetUtcNow();
        }
        else if (!joined)
        {
            user.ImproveTranscriptionSince = null;
        }

        await db.SaveChangesAsync();
        return await ViewAsync();
    }

    public async Task<bool> CanCorrectAsync(Guid userId, Recording recording)
        => recording.UserId == userId
            && recording.AudioBlobKey != null
            && await IsEnabledAsync()
            && await db.Users.AsNoTracking().AnyAsync(u => u.Id == userId && u.ImproveTranscriptionSince != null);

    public Task<bool> IsEnabledAsync()
        => db.ServerSettings.AsNoTracking().Where(s => s.Id == ServerSettings.ROW_ID).Select(s => s.ImproveTranscriptionEnabled).SingleAsync();

    private Guid UserId => currentUser.Id ?? throw new InvalidOperationException("The opt-in is always reached by a signed-in person.");

    private Task<bool> HasAudioAsync() => db.Recordings.AsNoTracking().AnyAsync(r => r.UserId == UserId && r.DeletedAt == null && r.AudioBlobKey != null);
}
