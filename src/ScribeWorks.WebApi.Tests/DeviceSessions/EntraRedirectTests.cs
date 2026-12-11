using System.Net;
using System.Web;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.DeviceSessions;
using ScribeWorks.WebApi.Infrastructure.Identity.Entra;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.DeviceSessions;

[TestFixture]
public class EntraRedirectTests : DeviceSignInFixture
{
    private const string GOLDEN_CODE = "Qm1x9v2LkT0aRz5nYwHc3dEoPuJ7sXgA";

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
        using var factory = TestAppFactory.Create(
            dbPath,
            ADMIN_EMAIL,
            Clock,
            new Dictionary<string, string?> { [DeviceSignIn.PUBLIC_URL_SETTING] = PUBLIC },
            configureServices: services => RegisterFixedMint(services, GOLDEN_CODE));
        var person = ClientFor(factory, ADMIN_EMAIL);
        var response = await PostMint(person, NewPkce().Challenge);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await BodyOf(response);
        ContractShape.AssertMatches(body, "device-sign-in/code-response.json");
        body["openAppUrl"]!.GetValue<string>().ShouldBe(Golden.Load("device-sign-in/code-response.json")["openAppUrl"]!.GetValue<string>());
        HttpUtility.ParseQueryString(new Uri(body["openAppUrl"]!.GetValue<string>()).Query)["entra_tenant"].ShouldBeNull();
        TestAppFactory.DeleteDatabase(dbPath);
    }

    private static void RegisterFixedMint(IServiceCollection services, string code)
    {
        services.RemoveAll<IDeviceSessions>();
        services.AddScoped<IDeviceSessions>(sp =>
        {
            var inner = ActivatorUtilities.CreateInstance<ScribeWorks.WebApi.Features.DeviceSessions.DeviceSessions>(sp);
            return new FixedMintCodeDeviceSessions(inner, sp.GetRequiredService<AppDbContext>(), sp.GetRequiredService<TimeProvider>(), code);
        });
    }
}

[TestFixture]
public class EntraRedirectGoldenTests : DeviceSignInFixture
{
    private const string GOLDEN_CODE = "Qm1x9v2LkT0aRz5nYwHc3dEoPuJ7sXgA";

    protected override Dictionary<string, string?> ExtraConfig => new()
    {
        [DeviceSignIn.PUBLIC_URL_SETTING] = "https://scribe.example.com",
        [EntraProxySettings.TENANT_ID_KEY] = "11111111-2222-3333-4444-555555555555",
        [EntraProxySettings.CLIENT_ID_KEY] = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        [EntraProxySettings.SCOPE_KEY] = "https://scribe-example.msappproxy.net/user_impersonation",
    };

    protected override Action<IServiceCollection>? ConfigureTestServices => services => RegisterFixedMint(services);

    [Test]
    public async Task Codes_WhenEntraConfigured_ShouldMatchEntraGolden()
    {
        var response = await PostMint(Client, NewPkce().Challenge);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await BodyOf(response);
        ContractShape.AssertMatches(body, "device-sign-in/code-response-entra.json");
        body["openAppUrl"]!.GetValue<string>().ShouldBe(Golden.Load("device-sign-in/code-response-entra.json")["openAppUrl"]!.GetValue<string>());
    }

    private static void RegisterFixedMint(IServiceCollection services)
    {
        services.RemoveAll<IDeviceSessions>();
        services.AddScoped<IDeviceSessions>(sp =>
        {
            var inner = ActivatorUtilities.CreateInstance<ScribeWorks.WebApi.Features.DeviceSessions.DeviceSessions>(sp);
            return new FixedMintCodeDeviceSessions(inner, sp.GetRequiredService<AppDbContext>(), sp.GetRequiredService<TimeProvider>(), GOLDEN_CODE);
        });
    }
}