namespace ScribeWorks.WebApi.Features.VoiceProfiles.Page;

/// <summary>The one rule for when an unused voice profile is deleted: the unused months after the later of last seen and made.</summary>
public static class VoiceExpiry
{
    public static DateTimeOffset DateOf(DateTimeOffset? lastSeenAt, DateTimeOffset createdAt, int unusedMonths)
    {
        var from = lastSeenAt is { } seen && seen > createdAt ? seen : createdAt;
        return from.AddMonths(unusedMonths);
    }
}
