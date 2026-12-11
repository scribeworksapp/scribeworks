using System.Buffers.Binary;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Matching;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Infrastructure.Identity.Device;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Phone;

// What the owner's own phone downloads. The only place a print leaves the server.
public interface IPhoneVoiceProfile
{
    // have is the version the phone holds, if any.
    Task<PhoneVoiceProfile> GetAsync(string? have);
}

// The one response in ScribeWorks that carries a voice print (D14), and only to the owner's own phone: the profile is found by the
// device session's own user, never by anything the caller sends. Every call also records what the phone holds. Nothing here logs
// a print, its length or its bytes.
// AG0009 asks for fields rather than the whole accessor, but the accessor is how a service reaches the request's principal.
#pragma warning disable AG0009
[RegisterPerRequest(For = typeof(IPhoneVoiceProfile))]
public sealed class PhoneVoiceProfiles(
    AppDbContext db,
    IHttpContextAccessor http,
    ICurrentUser currentUser,
    IVoiceEmbedder embedder,
    VoicePrints prints,
    TimeProvider clock) : IPhoneVoiceProfile
{
    public const int HAVE_MAX = 64;

    public async Task<PhoneVoiceProfile> GetAsync(string? have)
    {
        var sessionId = http.HttpContext is { } context ? DeviceSessionClaim.Of(context.User) : null;
        if (sessionId is null)
        {
            throw new NotFoundException(VoiceErrors.NO_DEVICE_SESSION);
        }

        if (have is { Length: > HAVE_MAX })
        {
            throw new BadRequestException(VoiceErrors.INVALID_REQUEST);
        }

        await RecordCopyAsync(sessionId.Value, have);
        var settings = await db.ServerSettings.AsNoTracking().SingleAsync(s => s.Id == ServerSettings.ROW_ID);
        if (!settings.VoiceProfilesEnabled)
        {
            return Empty(VoiceProfileRules.OFF);
        }

        var userId = currentUser.Id;
        var profile = await db.VoiceProfiles.AsNoTracking().SingleOrDefaultAsync(p => p.UserId == userId);
        if (profile is null)
        {
            return Empty(VoiceProfileRules.NONE);
        }

        var consentPolicyUrl = await db.VoiceEvents.AsNoTracking()
            .Where(e => e.Id == profile.ConsentId)
            .Select(e => e.PolicyUrl)
            .SingleOrDefaultAsync();
        var print = prints.TryUnprotect(profile.Print);
        var state = VoiceProfileRules.StateOf(profile, consentPolicyUrl, settings.VoicePolicyUrl, VoiceConsentText.Version, embedder.ModelSha, print is not null);
        if (!VoiceProfileRules.IsUsable(state) || print is null)
        {
            return Empty(VoiceProfileRules.NONE);
        }

        return new PhoneVoiceProfile(
            VoiceProfileRules.READY,
            profile.Id.ToString("N"),
            profile.ModelSha,
            profile.Dim,
            Convert.ToBase64String(LittleEndianBytes(print)),
            MatchRules.MatchAt,
            MatchRules.Margin);
    }

    private static PhoneVoiceProfile Empty(string state) => new(state, null, null, null, null, null, null);

    private async Task RecordCopyAsync(Guid sessionId, string? have)
    {
        var copy = await db.PhoneVoiceCopies.SingleOrDefaultAsync(c => c.DeviceSessionId == sessionId);
        if (copy is null)
        {
            copy = new PhoneVoiceCopy { DeviceSessionId = sessionId };
            db.PhoneVoiceCopies.Add(copy);
        }

        copy.HeldVersion = have;
        copy.SyncedAt = clock.GetUtcNow();
        await db.SaveChangesAsync();
    }

    // The wire form of a print: float32, little-endian, whatever the host.
    private static ReadOnlySpan<byte> LittleEndianBytes(float[] print)
    {
        var bytes = new byte[print.Length * sizeof(float)];
        for (var i = 0; i < print.Length; i++)
        {
            BinaryPrimitives.WriteSingleLittleEndian(bytes.AsSpan(i * sizeof(float)), print[i]);
        }

        return bytes;
    }
}
