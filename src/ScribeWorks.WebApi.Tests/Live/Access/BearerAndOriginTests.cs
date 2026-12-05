using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.DeviceSessions;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Live.Access;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Tests.DeviceSessions;

namespace ScribeWorks.WebApi.Tests.Live.Access;

// Contract L3, the access half, over each of /hubs/live's three transports: a phone connects with its device secret as an
// Authorization bearer or as the access_token query (on /hubs only), and a page on another site can't connect.
[TestFixture(HttpTransportType.WebSockets)]
[TestFixture(HttpTransportType.ServerSentEvents)]
[TestFixture(HttpTransportType.LongPolling)]
public sealed class BearerAndOriginTests(HttpTransportType transport) : DeviceSignInFixture
{
    private const string FOREIGN_ORIGIN = "https://elsewhere.example.test";

    private const string PUBLIC_URL = "https://scribe.example.test";

    private const string SESSION_COOKIE = AuthSetup.SESSION_COOKIE + "=anything";

    private ILiveEvents LiveEvents => Factory.Services.GetRequiredService<ILiveEvents>();

    // The test server's own origin, as a browser on the same site sends it.
    private string OwnOrigin => Factory.Server.BaseAddress.GetLeftPart(UriPartial.Authority);

    [Test]
    public async Task Connect_WhenAccessTokenQueryOnHubs_ShouldConnectAsThatDevice()
    {
        var (personId, secret) = await PhoneOfNewPersonAsync("query-phone@example.test");
        await using var receiver = await StartAsync(new HubReceiverOptions { AccessToken = secret });
        var marker = Guid.NewGuid();

        await LiveEvents.ToPersonAsync(await IdOfAsync(ADMIN_EMAIL), new RecordingChanged(Guid.NewGuid()));
        await LiveEvents.ToPersonAsync(personId, new RecordingChanged(marker));

        receiver.Url.Query.ShouldStartWith("?" + DeviceBearer.ACCESS_TOKEN_QUERY + "=");
        (await receiver.NextAsync()).GetProperty("recordingId").GetString().ShouldBe(marker.ToString("D"));
    }

    [Test]
    public async Task Api_WhenAccessTokenQuery_ShouldBe401()
    {
        var (_, secret) = await PhoneOfNewPersonAsync("api-query-phone@example.test");
        using var phone = PhoneWith(secret);
        (await phone.GetAsync("/api/probes/whoami")).StatusCode.ShouldBe(HttpStatusCode.OK);

        var response = await AnonymousClient.GetAsync($"/api/probes/whoami?{DeviceBearer.ACCESS_TOKEN_QUERY}={Uri.EscapeDataString(secret)}");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await ErrorOf(response)).ShouldBe(AuthSetup.NOT_SIGNED_IN);
    }

    [Test]
    public async Task Connect_WhenAuthorizationHeaderBearer_ShouldConnect()
    {
        var (personId, secret) = await PhoneOfNewPersonAsync("header-phone@example.test");
        await using var receiver = await StartAsync(new HubReceiverOptions { Bearer = secret });

        await LiveEvents.ToPersonAsync(personId, new DevicesChanged());

        (await receiver.NextAsync()).GetProperty("type").GetString().ShouldBe("devicesChanged");
    }

    [Test]
    public async Task Connect_WhenForeignOrigin_ShouldBe403()
    {
        var email = await TestUsers.ApprovedAsync("foreign-origin@example.test");

        var refused = await Should.ThrowAsync<HttpRequestException>(() => StartAsync(new HubReceiverOptions { Email = email, Origin = FOREIGN_ORIGIN }));

        refused.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        using var negotiate = new HttpRequestMessage(HttpMethod.Post, LiveHub.PATH + "/negotiate?negotiateVersion=1");
        negotiate.Headers.Add("Origin", FOREIGN_ORIGIN);
        using var client = ClientFor(email);
        var response = await client.SendAsync(negotiate);
        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await ErrorOf(response)).ShouldBe(HubOriginGuard.CROSS_SITE);
    }

    [Test]
    public async Task Connect_WhenSameOriginOrNoOrigin_ShouldConnect()
    {
        var email = await TestUsers.ApprovedAsync("same-origin@example.test");
        var personId = await IdOfAsync(email);
        await using var sameOrigin = await StartAsync(new HubReceiverOptions { Email = email, Origin = OwnOrigin });
        await using var noOrigin = await StartAsync(new HubReceiverOptions { Email = email });

        await LiveEvents.ToPersonAsync(personId, new AccountChanged());

        (await sameOrigin.NextAsync()).GetProperty("type").GetString().ShouldBe("accountChanged");
        (await noOrigin.NextAsync()).GetProperty("type").GetString().ShouldBe("accountChanged");
    }

    [Test]
    public async Task Connect_WhenPublicUrlSetAndOriginMatchesIt_ShouldConnect()
    {
        var email = await TestUsers.ApprovedAsync("public-url@example.test");
        await using var publicHost = Factory.WithWebHostBuilder(builder => builder.ConfigureAppConfiguration((_, config)
            => config.AddInMemoryCollection(new Dictionary<string, string?> { [DeviceSignIn.PUBLIC_URL_SETTING] = PUBLIC_URL + "/" })));

        await using var receiver = await HubReceiver.StartAsync(publicHost, new HubReceiverOptions { Transport = transport, Email = email, Origin = PUBLIC_URL });

        // The request's own origin no longer counts once a public URL is set.
        var refused = await Should.ThrowAsync<HttpRequestException>(()
            => HubReceiver.StartAsync(publicHost, new HubReceiverOptions { Transport = transport, Email = email, Origin = OwnOrigin }));
        refused.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task Connect_WhenForeignOriginWithQueryBearerAndNoCookie_ShouldConnect()
    {
        var (personId, secret) = await PhoneOfNewPersonAsync("native-phone@example.test");
        await using var receiver = await StartAsync(new HubReceiverOptions { AccessToken = secret, Origin = FOREIGN_ORIGIN });

        await LiveEvents.ToPersonAsync(personId, new AccountChanged());

        (await receiver.NextAsync()).GetProperty("type").GetString().ShouldBe("accountChanged");
    }

    [Test]
    public async Task Connect_WhenForeignOriginWithBearerAndCookie_ShouldBe403()
    {
        var (_, secret) = await PhoneOfNewPersonAsync("cookie-phone@example.test");

        var headerRefused = await Should.ThrowAsync<HttpRequestException>(()
            => StartAsync(new HubReceiverOptions { Bearer = secret, Cookie = SESSION_COOKIE, Origin = FOREIGN_ORIGIN }));
        var queryRefused = await Should.ThrowAsync<HttpRequestException>(()
            => StartAsync(new HubReceiverOptions { AccessToken = secret, Cookie = SESSION_COOKIE, Origin = FOREIGN_ORIGIN }));

        headerRefused.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        queryRefused.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    private Task<HubReceiver> StartAsync(HubReceiverOptions options) => HubReceiver.StartAsync(Factory, options with { Transport = transport });

    // A new approved person, signed in on a phone through the code and exchange flow: their id and the phone's secret.
    private async Task<(Guid PersonId, string Secret)> PhoneOfNewPersonAsync(string email)
    {
        await TestUsers.ApprovedAsync(email);
        using var person = ClientFor(email);
        var exchange = await SignInPhoneAsync(person);
        return (await IdOfAsync(email), SecretOf(exchange));
    }

    private async Task<Guid> IdOfAsync(string email)
    {
        var body = (await Client.GetFromJsonAsync<JsonNode>("/api/admin/people"))!;
        var row = body["rows"]!.AsArray().Single(r => r!["email"]!.GetValue<string>() == email)!;
        return Guid.Parse(row["id"]!.GetValue<string>());
    }
}
