using ScribeWorks.WebApi.Features.DeviceSessions.Views;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Page;

/// <summary>Where the profile lives (V2 "places"): this server first, then each live phone that has something to do about it.</summary>
public static class VoicePlaces
{
    // version is the profile's Id in "N" format, or null when the person has no profile. usable is VoiceProfileRules.IsUsable.
    public static IReadOnlyList<VoicePlace> Of(
        string? version,
        string state,
        bool usable,
        IReadOnlyList<DeviceRow> phones,
        IReadOnlyDictionary<Guid, PhoneVoiceCopy> copies,
        DateTimeOffset now)
    {
        var places = new List<VoicePlace>();
        if (version != null)
        {
            var serverDetail = state == VoiceProfileRules.NEEDS_CONSENT ? VoiceLabels.NOT_USED_UNTIL_SIGN : "";
            places.Add(new VoicePlace("server", "This server", false, VoiceLabels.HAS_IT, true, null, serverDetail));
        }

        foreach (var phone in phones)
        {
            copies.TryGetValue(phone.Id, out var copy);
            var held = copy?.HeldVersion;
            var label = LabelOf(version, usable, held);
            if (label != null)
            {
                places.Add(new VoicePlace(
                    "phone",
                    phone.DeviceName,
                    phone.Current,
                    label,
                    held != null,
                    copy == null ? null : VoiceLabels.Synced(copy.SyncedAt, now),
                    ""));
            }
        }

        return places;
    }

    private static string? LabelOf(string? version, bool usable, string? held)
    {
        if (usable)
        {
            return held == version ? VoiceLabels.HAS_IT : VoiceLabels.GETS_IT;
        }

        return held != null ? VoiceLabels.REMOVES_IT : null;
    }
}
