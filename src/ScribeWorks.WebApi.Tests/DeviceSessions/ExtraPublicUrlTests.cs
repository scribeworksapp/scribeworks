using System.Net;
using System.Net.Http.Json;
using System.Web;
using Microsoft.Extensions.Time.Testing;
using ScribeWorks.WebApi.Features.DeviceSessions;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Tests.DeviceSessions;

// A second hostname is this same server. The phone's issuer follows the request host when that host is configured,
// and stays the canonical URL for any other host. A bad extra URL stops startup before the database is created.
[TestFixture]
public sealed class ExtraPublicUrlTests : DeviceSignInFixture
{
    private const string CANONICAL = "https://scribe.example.test";

    private const string EXTRA = "https://phone.scribe.example.test";

    protected override Dictionary<string, string?> ExtraConfig => new()
    {
        [DeviceSignIn.PUBLIC_URL_SETTING] = CANONICAL,
        [PublicOrigins.EXTRA_URLS_SETTING] = EXTRA + "/",
    };

    [Test]
    public async Task Codes_WhenHostIsAnExtraPublicUrl_ShouldIssueThatOrigin()
    {
        var (_, challenge) = NewPkce();
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/auth/device-sessions/codes")
        {
            Content = JsonContent.Create(new { challenge, state = STATE, deviceName = "Pixel 9" }),
        };
        request.Headers.TryAddWithoutValidation("Host", "Phone.Scribe.Example.Test");

        var response = await Client.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        IssuerOf(await BodyOf(response)).ShouldBe(EXTRA);
    }

    [Test]
    public async Task Codes_WhenHostIsNotConfigured_ShouldIssueTheCanonicalUrl()
    {
        var response = await PostMint(Client, NewPkce().Challenge);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        IssuerOf(await BodyOf(response)).ShouldBe(CANONICAL);
    }

    [Test]
    public void Parse_WhenAnEntryIsNotAnAbsoluteUrl_ShouldThrow()
    {
        var error = Should.Throw<InvalidOperationException>(() => PublicOrigins.Parse("https://ok.example, phone.example"));

        error.Message.ShouldContain($"{PublicOrigins.EXTRA_URLS_SETTING} has 'phone.example'");
    }

    [Test]
    public void Startup_WhenExtraPublicUrlIsNotAbsolute_ShouldFailBeforeTheDatabaseExists()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            using var factory = TestAppFactory.Create(
                dbPath,
                "admin@example.test",
                new FakeTimeProvider(),
                new() { [PublicOrigins.EXTRA_URLS_SETTING] = "phone.scribe.example.test" });

            var error = Should.Throw<Exception>(() => factory.Services);

            AllMessages(error).ShouldContain($"{PublicOrigins.EXTRA_URLS_SETTING} has '", Case.Sensitive);
            File.Exists(dbPath).ShouldBeFalse("a bad value must stop startup before the migrations create the database");
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    private static string IssuerOf(System.Text.Json.Nodes.JsonNode body)
    {
        var url = new Uri(body["openAppUrl"]!.GetValue<string>());
        return HttpUtility.ParseQueryString(url.Query)["iss"]!;
    }

    private static string AllMessages(Exception error)
    {
        var messages = new List<string>();
        for (Exception? current = error; current != null; current = current.InnerException)
        {
            messages.Add(current.Message);
        }
        return string.Join(" | ", messages);
    }
}
