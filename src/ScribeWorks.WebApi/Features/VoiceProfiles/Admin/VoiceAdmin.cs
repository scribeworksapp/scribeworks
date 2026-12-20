using System.Globalization;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Shared;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Admin;

// The admin's switch, policy link and unused-months setting.
public interface IVoiceAdmin
{
    Task<AdminVoiceView> GetAsync();

    Task<AdminVoiceView> SetAsync(AdminVoiceRequest request);
}

// Admins see counts only, never who has a profile (D25). A call is one transaction; people are told after it commits.
[RegisterPerRequest(For = typeof(IVoiceAdmin))]
public sealed class VoiceAdmin(AppDbContext db, ICurrentUser currentUser, VoicePrints prints, VoiceAccountNotice notice, TimeProvider clock, ISharedVoiceAdminCard sharedCard) : IVoiceAdmin
{
    // The Client on events the server writes itself, as opposed to "web" or a phone's name.
    public const string SERVER_CLIENT = "server";

    private const string CONFIRM_WORD = "DELETE";

    private const string WEB_CLIENT = "web";

    private const string KEY_STORE_LABEL = "Set SCRIBEWORKS_BLOB_S3_CONNECTION to an S3 bucket, or SCRIBEWORKS_VOICE_KEYS_DIR to a mounted folder, and restart before you turn voice profiles on.";

    private const string BUCKET_LABEL = "The server can't keep them in the SCRIBEWORKS_BLOB_S3_CONNECTION bucket. Check that it can list, read and write under voice-keys/. The server log has the error.";

    private static readonly string[] CHECKLIST =
    [
        "We have published the retention policy above",
        "People here can't be made to create a profile",
        "We've read Voice profiles and the law",
    ];

    private enum Change
    {
        On,
        Off,
        NewPolicy,
        Months,
    }

    public async Task<AdminVoiceView> GetAsync()
    {
        var settings = await db.ServerSettings.AsNoTracking().SingleAsync(s => s.Id == ServerSettings.ROW_ID);
        var keyStoreReady = prints.IsKeyStoreReady;
        string? turnedOn = null;
        string? ticked = null;
        if (settings.VoiceProfilesEnabled)
        {
            var latest = await db.VoiceEvents.AsNoTracking().Where(e => e.Kind == VoiceEventKind.SwitchedOn).OrderByDescending(e => e.At).FirstOrDefaultAsync();
            if (latest is not null)
            {
                var name = await db.Users.AsNoTracking().Where(u => u.Id == latest.UserId).Select(u => u.Name).SingleAsync();
                var at = latest.At.UtcDateTime;
                turnedOn = string.Create(CultureInfo.InvariantCulture, $"Turned on by {name}, {at:ddd d MMM yyyy}");
                ticked = string.Create(CultureInfo.InvariantCulture, $"Ticked by {name}, {at:d MMM yyyy}");
            }
        }

        return new AdminVoiceView(
            settings.VoiceProfilesEnabled,
            settings.VoiceUnusedMonths,
            settings.VoicePolicyUrl,
            CHECKLIST,
            ProfilesLabel(await db.VoiceProfiles.CountAsync()),
            turnedOn,
            ticked,
            keyStoreReady,
            KeyStoreLabel(keyStoreReady),
            keyStoreReady ? await UnreadableLabelAsync() : null,
            VoiceConsentText.LAW_PAGE,
            await sharedCard.ViewAsync());
    }

    public async Task<AdminVoiceView> SetAsync(AdminVoiceRequest request)
    {
        var change = Check(request);
        List<Guid> toTell;
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            var settings = await db.ServerSettings.SingleAsync(s => s.Id == ServerSettings.ROW_ID);
            toTell = change switch
            {
                Change.Off => await TurnOffAsync(settings),
                Change.On when !settings.VoiceProfilesEnabled => await TurnOnAsync(settings, request),
                Change.Months => [],
                _ => await ChangePolicyAsync(settings, request),
            };
            if (request.UnusedMonths is { } months)
            {
                settings.VoiceUnusedMonths = months;
            }

            await db.SaveChangesAsync();
            await transaction.CommitAsync();
        }

        await notice.TellAsync(toTell);
        return await GetAsync();
    }

    private static Change Check(AdminVoiceRequest request)
    {
        if (request.UnusedMonths is < 1 or > 24)
        {
            throw new BadRequestException(VoiceErrors.INVALID_REQUEST, "unusedMonths");
        }

        if (request.Enabled == false)
        {
            if (request.Confirm != CONFIRM_WORD)
            {
                throw new BadRequestException(VoiceErrors.CONFIRM_REQUIRED, "confirm");
            }

            return request is { PolicyUrl: null, Checklist: null, UnusedMonths: null } ? Change.Off : throw new BadRequestException(VoiceErrors.INVALID_REQUEST);
        }

        if (request.Confirm is not null)
        {
            throw new BadRequestException(VoiceErrors.INVALID_REQUEST, "confirm");
        }

        if (request.Enabled == true || request.PolicyUrl is not null || request.Checklist is not null)
        {
            RequirePolicyAndChecklist(request);
            return request.Enabled == true ? Change.On : Change.NewPolicy;
        }

        return request.UnusedMonths is not null ? Change.Months : throw new BadRequestException(VoiceErrors.INVALID_REQUEST);
    }

    private static void RequirePolicyAndChecklist(AdminVoiceRequest request)
    {
        if (!IsPolicyUrl(request.PolicyUrl))
        {
            throw new BadRequestException(VoiceErrors.POLICY_URL_REQUIRED, "policyUrl");
        }

        if (request.Checklist != true)
        {
            throw new BadRequestException(VoiceErrors.CHECKLIST_REQUIRED, "checklist");
        }
    }

    private static bool IsPolicyUrl(string? value)
        => value is { Length: > 0 and <= ServerSettings.VOICE_POLICY_URL_MAX }
            && Uri.TryCreate(value, UriKind.Absolute, out var uri)
            && uri.Scheme is "http" or "https";

    private async Task<List<Guid>> TurnOnAsync(ServerSettings settings, AdminVoiceRequest request)
    {
        if (!prints.IsKeyStoreReady)
        {
            throw new ConflictException(VoiceErrors.KEYS_MISSING);
        }

        settings.VoiceProfilesEnabled = true;
        settings.VoicePolicyUrl = request.PolicyUrl;
        AddAdminEvent(VoiceEventKind.SwitchedOn, request.PolicyUrl);
        return [];
    }

    // A new URL: everyone signs again. VoiceProfileRules reads each profile as needs_consent, so no profile is touched; their
    // phones are told so they sync and drop the print. The same URL again changes nothing but the months.
    private async Task<List<Guid>> ChangePolicyAsync(ServerSettings settings, AdminVoiceRequest request)
    {
        if (!settings.VoiceProfilesEnabled)
        {
            throw new BadRequestException(VoiceErrors.INVALID_REQUEST, "policyUrl");
        }

        if (request.PolicyUrl == settings.VoicePolicyUrl)
        {
            return [];
        }

        settings.VoicePolicyUrl = request.PolicyUrl;
        AddAdminEvent(VoiceEventKind.SwitchedOn, request.PolicyUrl);
        return await db.VoiceProfiles.Select(p => p.UserId).ToListAsync();
    }

    private async Task<List<Guid>> TurnOffAsync(ServerSettings settings)
    {
        if (!settings.VoiceProfilesEnabled)
        {
            return [];
        }

        settings.VoiceProfilesEnabled = false;
        if (settings.SharedMatchingEnabled)
        {
            settings.SharedMatchingEnabled = false;
            AddAdminEvent(VoiceEventKind.SharedSwitchedOff, null);
        }

        var lost = new List<Guid>();
        foreach (var profile in await db.VoiceProfiles.AsNoTracking().Select(p => new { p.Id, p.UserId }).ToListAsync())
        {
            if (await db.VoiceProfiles.Where(p => p.Id == profile.Id).ExecuteDeleteAsync() == 1)
            {
                db.VoiceEvents.Add(new VoiceEvent { UserId = profile.UserId, Kind = VoiceEventKind.DeletedBySwitchOff, At = clock.GetUtcNow(), Client = SERVER_CLIENT });
                lost.Add(profile.UserId);
            }
        }

        await db.VoiceEnrolmentChunks.ExecuteDeleteAsync();
        AddAdminEvent(VoiceEventKind.SwitchedOff, null);
        return lost;
    }

    private void AddAdminEvent(VoiceEventKind kind, string? policyUrl)
    {
        db.VoiceEvents.Add(new VoiceEvent
        {
            UserId = currentUser.Id ?? throw new UnauthorizedException("unauthorized"),
            Kind = kind,
            At = clock.GetUtcNow(),
            Client = WEB_CLIENT,
            PolicyUrl = policyUrl,
        });
    }

    private async Task<string?> UnreadableLabelAsync()
    {
        var unreadable = (await db.VoiceProfiles.AsNoTracking().Select(p => p.Print).ToListAsync()).Count(print => prints.TryUnprotect(print) is null);

        return unreadable switch
        {
            0 => null,
            1 => "1 voice print can't be read",
            _ => string.Create(CultureInfo.InvariantCulture, $"{unreadable} voice prints can't be read"),
        };
    }

    private string? KeyStoreLabel(bool ready)
    {
        if (ready)
        {
            return null;
        }

        return prints.UsesBucket ? BUCKET_LABEL : KEY_STORE_LABEL;
    }

    private static string ProfilesLabel(int count) => count switch
    {
        0 => "No one has a voice profile",
        1 => "1 person has a voice profile",
        _ => string.Create(CultureInfo.InvariantCulture, $"{count} people have a voice profile"),
    };
}
