using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Matching;

// What the shared matching tests do to the database that VoiceKit has no call for.
public sealed class SharedArrange(IServiceProvider services)
{
    // Lena stops: her profile stays but she no longer signed for everyone's recordings.
    public async Task StopAsync(string email)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var lower = email.ToLowerInvariant();
        var id = await db.Users.AsNoTracking().Where(u => u.Email.ToLower() == lower).Select(u => u.Id).SingleAsync();
        var profile = await db.VoiceProfiles.SingleOrDefaultAsync(p => p.UserId == id);
        if (profile != null)
        {
            profile.SharedConsentId = null;
            await db.SaveChangesAsync();
        }
    }

    // A speaker taken out of the recording (soft, as the app does it).
    public async Task RemoveSpeakerAsync(Guid recordingId, int number)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var speaker = await db.Speakers.SingleAsync(s => s.RecordingId == recordingId && s.Number == number);
        speaker.RemovedAt = scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow();
        await db.SaveChangesAsync();
    }
}
