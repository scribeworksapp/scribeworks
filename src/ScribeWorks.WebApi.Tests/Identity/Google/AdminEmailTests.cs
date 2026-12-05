using System.Net.Http.Json;
using ScribeWorks.WebApi.Tests.Auth;
using ScribeWorks.WebApi.Tests.Dtos;

namespace ScribeWorks.WebApi.Tests.Identity.Google;

// SCRIBEWORKS_ADMIN_EMAIL is written by hand, so stray spaces and capitals around it still name the first admin.
[TestFixture]
public class AdminEmailTests
{
    [Test]
    public async Task SignIn_WhenAdminEmailHasSpacesAndCapitals_ShouldBecomeAdmin()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        await using var host = TestAppFactory.Create(dbPath, "  First.Admin@Example.test  ", new Microsoft.Extensions.Time.Testing.FakeTimeProvider());
        using var client = host.CreateClient();
        client.DefaultRequestHeaders.Add(TestAuthHandler.HEADER, "first.admin@example.test");

        var me = (await client.GetFromJsonAsync<MeDto>("/api/me"))!;

        me.State.ShouldBe("approved");
        me.IsAdmin.ShouldBeTrue();
        await host.DisposeAsync();
        TestAppFactory.DeleteDatabase(dbPath);
    }
}
