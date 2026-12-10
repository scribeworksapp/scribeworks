using ScribeWorks.WebApi.Tests.VoiceProfiles.Kit;

namespace ScribeWorks.WebApi.Tests.Accounts;

// Reads and clears a person's LastSeenAt through VoiceKit, the one place tests may reach the database for it.
internal static class LastSeenRead
{
    public static async Task<DateTimeOffset?> OfAsync(ApiTestFixture fixture, string email)
        => (await new VoiceKit(fixture.Factory.Services).ReadVoiceAsync(email)).LastSeenAt;

    public static Task ClearAsync(ApiTestFixture fixture, string email)
        => new VoiceKit(fixture.Factory.Services).SetLastSeenAsync(email, null);
}
