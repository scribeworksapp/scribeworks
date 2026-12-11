using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Data;

[TestFixture]
[PostgresOnly("Counts the app's own keys table, which only exists on Postgres.")]
public class VoicePrintsPostgresTests : VoiceFixture
{
    [Test]
    public async Task Protect_ShouldAddNoRowToDataProtectionKeys()
    {
        await TestUsers.ApprovedAsync("voice-pg-keys@example.test");
        var before = await CountKeysAsync();

        await Voice.SeedProfileAsync("voice-pg-keys@example.test", [0.6f, 0.8f], new string('a', 64));

        (await CountKeysAsync()).ShouldBe(before);
    }

    private async Task<int> CountKeysAsync()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PostgresAppDbContext>();
        return await db.DataProtectionKeys.CountAsync();
    }
}
