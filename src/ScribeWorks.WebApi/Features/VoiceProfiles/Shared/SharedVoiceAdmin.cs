using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.VoiceProfiles.Admin;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

// The second switch under voice profiles. Turning it off deletes nothing and keeps every choice, so turning it on again asks no one
// to sign. People who signed are told after the change commits, so an open page refreshes.
[RegisterPerRequest(For = typeof(ISharedVoiceAdmin))]
public sealed class SharedVoiceAdmin(AppDbContext db, ICurrentUser currentUser, IVoiceAdmin admin, VoiceAccountNotice notice, TimeProvider clock) : ISharedVoiceAdmin
{
    private const int PLACES_MAX = 50;

    private const int PLACE_LENGTH_MAX = 60;

    private const string WEB_CLIENT = "web";

    private enum Change
    {
        On,
        Off,
        Places,
    }

    public async Task<AdminVoiceView> SetAsync(AdminSharedRequest request)
    {
        var change = Check(request);
        var places = change == Change.Off ? [] : CleanPlaces(request.Places);
        List<Guid> toTell = [];
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            var settings = await db.ServerSettings.SingleAsync(s => s.Id == ServerSettings.ROW_ID);
            if (!settings.VoiceProfilesEnabled)
            {
                throw new ConflictException(VoiceErrors.PROFILES_OFF);
            }

            switch (change)
            {
                case Change.On when !settings.SharedMatchingEnabled:
                    settings.SharedMatchingEnabled = true;
                    settings.SharedMatchingPlaces = SharedPlaces.Join(places);
                    AddEvent(VoiceEventKind.SharedSwitchedOn, places);
                    toTell = await SignedPeopleAsync();
                    break;
                case Change.Off when settings.SharedMatchingEnabled:
                    settings.SharedMatchingEnabled = false;
                    AddEvent(VoiceEventKind.SharedSwitchedOff, null);
                    toTell = await SignedPeopleAsync();
                    break;
                case Change.On or Change.Places:
                    if (!settings.SharedMatchingEnabled)
                    {
                        throw new ConflictException(VoiceErrors.SHARED_OFF);
                    }

                    if (!SharedPlaces.Parse(settings.SharedMatchingPlaces).SequenceEqual(places))
                    {
                        settings.SharedMatchingPlaces = SharedPlaces.Join(places);
                        AddEvent(VoiceEventKind.SharedPlacesChanged, places);
                    }

                    break;
            }

            await db.SaveChangesAsync();
            await transaction.CommitAsync();
        }

        await notice.TellAsync(toTell);
        return await admin.GetAsync();
    }

    private static Change Check(AdminSharedRequest request) => request switch
    {
        { Enabled: true, Places: null } => throw new BadRequestException(VoiceErrors.PLACES_REQUIRED, "places"),
        { Enabled: true, Checklist: not true } => throw new BadRequestException(VoiceErrors.CHECKLIST_REQUIRED, "checklist"),
        { Enabled: true } => Change.On,
        { Enabled: false, Places: null, Checklist: null } => Change.Off,
        { Enabled: null, Places: not null, Checklist: null } => Change.Places,
        _ => throw new BadRequestException(VoiceErrors.INVALID_REQUEST),
    };

    // Trimmed, without empty ones or repeats (ignoring case), in the order given.
    private static List<string> CleanPlaces(IReadOnlyList<string>? requested)
    {
        var places = (requested ?? [])
            .Select(p => p?.Trim() ?? string.Empty)
            .Where(p => p.Length > 0)
            .DistinctBy(p => p, StringComparer.OrdinalIgnoreCase)
            .ToList();
        return places.Count is 0 or > PLACES_MAX || places.Any(p => p.Length > PLACE_LENGTH_MAX)
            ? throw new BadRequestException(VoiceErrors.PLACES_REQUIRED, "places")
            : places;
    }

    private Task<List<Guid>> SignedPeopleAsync() => db.VoiceProfiles.Where(p => p.SharedConsentId != null).Select(p => p.UserId).ToListAsync();

    private void AddEvent(VoiceEventKind kind, IReadOnlyList<string>? places)
        => db.VoiceEvents.Add(new VoiceEvent
        {
            UserId = currentUser.Id ?? throw new UnauthorizedException("unauthorized"),
            Kind = kind,
            At = clock.GetUtcNow(),
            Client = WEB_CLIENT,
            Places = places is null ? null : SharedPlaces.Join(places),
        });
}
