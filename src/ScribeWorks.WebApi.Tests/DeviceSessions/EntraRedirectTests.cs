using System.Net;
using System.Web;
using ScribeWorks.WebApi.Features.DeviceSessions;
using ScribeWorks.WebApi.Infrastructure.Identity.Entra;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.DeviceSessions;

[TestFixture]
public class EntraRedirectTests : DeviceSignInFixture
{
    private const string PUBLIC = "https://scribe.example.com";

    private const string TENANT = "11111111-2222-3333-4444-555555555555";

    private const string CLIENT = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

    private const string SCOPE = "https://scribe-example.msappproxy.net/user_impersonation";

    protected override Dictionary<string, string?> ExtraConfig => new()
    {
        [DeviceSignIn.PUBLIC_URL_SETTING] = PUBLIC,
        [EntraProxySettings.TENANT_ID_KEY] = TENANT,
        [EntraProxySettings.CLIENT_ID_KEY] = CLIENT,
        [EntraProxySettings.SCOPE_KEY] = SCOPE,
    };

    [Test]
    public async Task Codes_WhenEntraConfigured_ShouldMatchEntraGolden()
    {
        var response = await PostMint(Client, NewPkce().Challenge);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await BodyOf(response);
        ContractShape.AssertMatches(body, "device-sign-in/code-response-entra.json");
        OpenAppUrlExceptCodeAndState(body["openAppUrl"]!.GetValue<string>(), "device-sign-in/code-response-entra.json");
    }

    [Test]
    public async Task Codes_WhenEntraConfigured_ShouldAddEntraValues()
    {
        var response = await PostMint(Client, NewPkce().Challenge);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var url = new Uri((await BodyOf(response))["openAppUrl"]!.GetValue<string>());
        var query = HttpUtility.ParseQueryString(url.Query);
        query["iss"].ShouldBe(PUBLIC);
        var tail = url.Query[(url.Query.IndexOf("&iss=", StringComparison.Ordinal) + "&iss=".Length)..];
        tail.ShouldBe(
            $"{Uri.EscapeDataString(PUBLIC)}&entra_tenant={Uri.EscapeDataString(TENANT)}"
            + $"&entra_client={Uri.EscapeDataString(CLIENT)}&entra_scope={Uri.EscapeDataString(SCOPE)}");
        query["entra_tenant"].ShouldBe(TENANT);
        query["entra_client"].ShouldBe(CLIENT);
        query["entra_scope"].ShouldBe(SCOPE);
    }

    [Test]
    public async Task Codes_WhenEntraNotConfigured_ShouldMatchToday()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            using var factory = TestAppFactory.Create(
                dbPath,
                ADMIN_EMAIL,
                Clock,
                new Dictionary<string, string?> { [DeviceSignIn.PUBLIC_URL_SETTING] = PUBLIC });
            var person = ClientFor(factory, ADMIN_EMAIL);
            var response = await PostMint(person, NewPkce().Challenge);

            response.StatusCode.ShouldBe(HttpStatusCode.OK);
            var body = await BodyOf(response);
            ContractShape.AssertMatches(body, "device-sign-in/code-response.json");
            OpenAppUrlExceptCodeAndState(body["openAppUrl"]!.GetValue<string>(), "device-sign-in/code-response.json");
            HttpUtility.ParseQueryString(new Uri(body["openAppUrl"]!.GetValue<string>()).Query)["entra_tenant"].ShouldBeNull();
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    private static void OpenAppUrlExceptCodeAndState(string actualOpenAppUrl, string goldenPath)
    {
        var goldenOpenAppUrl = Golden.Load(goldenPath)["openAppUrl"]!.GetValue<string>();
        var actualQuery = HttpUtility.ParseQueryString(new Uri(actualOpenAppUrl).Query);
        var goldenQuery = HttpUtility.ParseQueryString(new Uri(goldenOpenAppUrl).Query);
        var expected = goldenOpenAppUrl
            .Replace($"code={goldenQuery["code"]}", $"code={actualQuery["code"]}", StringComparison.Ordinal)
            .Replace($"state={goldenQuery["state"]}", $"state={actualQuery["state"]}", StringComparison.Ordinal);
        actualOpenAppUrl.ShouldBe(expected);
    }
}