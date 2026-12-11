using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Data;

// The first line of every voice command: the admin switch for voice profiles must be on.
[RegisterPerRequest]
public sealed class VoiceGuard(AppDbContext db)
{
    public const string OFF = "voice_profiles_off";

    public Task<bool> IsOnAsync()
        => db.ServerSettings.AsNoTracking().Where(s => s.Id == ServerSettings.ROW_ID).Select(s => s.VoiceProfilesEnabled).SingleAsync();

    // 409 voice_profiles_off when the switch is off.
    public async Task RequireOnAsync()
    {
        if (!await IsOnAsync())
        {
            throw new ConflictException(OFF);
        }
    }
}
