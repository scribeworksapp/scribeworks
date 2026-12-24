using System.Globalization;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

// Counts only, never who (the admin sees how many signed, not which people).
[RegisterPerRequest(For = typeof(ISharedVoiceAdminCard))]
public sealed class SharedVoiceAdminCard(AppDbContext db, ISharedVoiceReader reader) : ISharedVoiceAdminCard
{
    private static readonly string[] CHECKLIST =
    [
        "Our retention policy says profiles can also name people in colleagues' recordings",
        "We tell people in meetings that voices may be compared with colleagues' voice profiles",
        "We've done an impact assessment for this, or checked that we don't need one",
        "We've read the shared matching part of Voice profiles and the law",
    ];

    public async Task<AdminSharedView?> ViewAsync()
    {
        var settings = await db.ServerSettings.AsNoTracking().SingleAsync(s => s.Id == ServerSettings.ROW_ID);
        if (!settings.VoiceProfilesEnabled)
        {
            return null;
        }

        var counts = await reader.CountsAsync();
        string? turnedOn = null;
        string? ticked = null;
        if (settings.SharedMatchingEnabled)
        {
            var latest = await db.VoiceEvents.AsNoTracking().Where(e => e.Kind == VoiceEventKind.SharedSwitchedOn).OrderByDescending(e => e.At).FirstOrDefaultAsync();
            if (latest is not null)
            {
                var name = await db.Users.AsNoTracking().Where(u => u.Id == latest.UserId).Select(u => u.Name).SingleAsync();
                var at = latest.At.UtcDateTime;
                turnedOn = string.Create(CultureInfo.InvariantCulture, $"Turned on by {name}, {at:ddd d MMM yyyy}");
                ticked = string.Create(CultureInfo.InvariantCulture, $"Ticked by {name}, {at:d MMM yyyy}");
            }
        }

        return new AdminSharedView(
            settings.SharedMatchingEnabled,
            SharedPlaces.Parse(settings.SharedMatchingPlaces),
            CHECKLIST,
            CoversLabel(settings.SharedMatchingEnabled, counts.People),
            turnedOn,
            ticked,
            SignedLabel(counts.Signed, counts.Profiles),
            counts.Signed,
            counts.Profiles);
    }

    private static string CoversLabel(bool on, int people) => (on, people) switch
    {
        (true, _) => "Every recording on this server",
        (false, 1) => "Someone who signs can be named in recordings made by the 1 person here, and by anyone you approve later.",
        _ => string.Create(CultureInfo.InvariantCulture, $"Someone who signs can be named in recordings made by any of the {people} people here, and by anyone you approve later."),
    };

    private static string SignedLabel(int signed, int profiles) => (profiles, signed) switch
    {
        (0, _) => "No one has a voice profile yet",
        (1, 1) => "The 1 person with a voice profile signed for this",
        (1, _) => "The 1 person with a voice profile hasn't signed for this yet",
        (_, 0) => string.Create(CultureInfo.InvariantCulture, $"None of the {profiles} people with a voice profile signed for this yet"),
        _ => string.Create(CultureInfo.InvariantCulture, $"{signed} of the {profiles} people with a voice profile signed for this"),
    };
}
