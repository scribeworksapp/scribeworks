using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.DeviceSessions;

[TestFixture]
public class SessionsTests : DeviceSignInFixture
{
    [Test]
    public async Task Sessions_WhenListed_ShouldShowOwnLiveOnly()
    {
        using var alice = ClientFor(await TestUsers.ApprovedAsync("alice@example.test"));
        using var bob = ClientFor(await TestUsers.ApprovedAsync("bob@example.test"));
        var first = await SignInPhoneAsync(alice, "Pixel 9");
        Clock.Advance(TimeSpan.FromMinutes(1));
        var second = await SignInPhoneAsync(alice, "Galaxy Tab");
        var ended = await SignInPhoneAsync(alice, "Old phone");
        await SignInPhoneAsync(bob, "Bob's phone");
        using var endedPhone = PhoneWith(SecretOf(ended));
        (await endedPhone.DeleteAsync("/api/auth/device-sessions/current")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var body = (await alice.GetFromJsonAsync<JsonNode>("/api/auth/device-sessions"))!;

        ContractShape.AssertMatches(body, "device-sign-in/device-sessions.json");
        body["devices"]!.AsArray().Select(d => d!["deviceName"]!.GetValue<string>()).ShouldBe(["Galaxy Tab", "Pixel 9"]);
        body["devices"]!.AsArray().ShouldAllBe(d => !d!["current"]!.GetValue<bool>());
        using var phone = PhoneWith(SecretOf(first));
        var fromPhone = (await phone.GetFromJsonAsync<JsonNode>("/api/auth/device-sessions"))!;
        fromPhone["devices"]!.AsArray().Single(d => d!["current"]!.GetValue<bool>())!["id"]!.GetValue<string>().ShouldBe(SessionIdOf(first));
        SessionIdOf(second).ShouldNotBe(SessionIdOf(first));
    }

    [Test]
    public async Task Sessions_WhenPhoneHasRecordings_ShouldShowSourcesAndCountWithoutDeleted()
    {
        using var alice = ClientFor(await TestUsers.ApprovedAsync("counts@example.test"));
        using var bob = ClientFor(await TestUsers.ApprovedAsync("counts-other@example.test"));
        await SignInPhoneAsync(alice, "Pixel 9");
        await SignInPhoneAsync(alice, "Galaxy Tab");
        await UploadAsync(alice, "c-1", "plaud", "Pixel 9");
        await UploadAsync(alice, "c-2", "mic", "Pixel 9");
        await UploadAsync(alice, "c-3", "mic", "Pixel 9");
        var deleted = await UploadAsync(alice, "c-4", "file", "Pixel 9");
        await UploadAsync(bob, "c-5", "file", "Pixel 9");
        (await alice.DeleteAsync($"/api/recordings/{deleted}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var body = (await alice.GetFromJsonAsync<JsonNode>("/api/auth/device-sessions"))!;

        ContractShape.AssertMatches(body, "device-sign-in/device-sessions.json");
        var devices = body["devices"]!.AsArray().ToDictionary(d => d!["deviceName"]!.GetValue<string>(), d => d!);
        devices["Pixel 9"]["sources"]!.AsArray().Select(x => x!.GetValue<string>()).ShouldBe(["Phone mic", "Plaud"]);
        devices["Pixel 9"]["recordings"]!.GetValue<int>().ShouldBe(3);
        devices["Galaxy Tab"]["sources"]!.AsArray().ShouldBeEmpty();
        devices["Galaxy Tab"]["recordings"]!.GetValue<int>().ShouldBe(0);
    }

    private static async Task<string> UploadAsync(HttpClient client, string externalId, string sourceKind, string phoneName)
    {
        var response = await client.PostAsJsonAsync("/api/recordings", new
        {
            sourceKind,
            sourceName = "Source",
            externalId,
            title = "T",
            recordedAt = "2026-12-05T07:15:00+07:00",
            durationMs = 1000,
            phoneName,
            language = "en",
            engine = "whisper-small",
            segments = new[] { new { startMs = 0, endMs = 1000, text = "hello" } },
        });
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JsonNode>())!["id"]!.GetValue<string>();
    }

    [Test]
    public async Task Sessions_WhenDeleted_ShouldEnd()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("deleter@example.test"));
        var exchange = await SignInPhoneAsync(person);
        using var phone = PhoneWith(SecretOf(exchange));

        var response = await person.DeleteAsync($"/api/auth/device-sessions/{SessionIdOf(exchange)}");

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await phone.GetAsync("/api/probes/ping")).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await person.GetFromJsonAsync<JsonNode>("/api/auth/device-sessions"))!["devices"]!.AsArray().ShouldBeEmpty();
        (await person.DeleteAsync($"/api/auth/device-sessions/{SessionIdOf(exchange)}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Sessions_WhenDeleteOthers_ShouldReturn404()
    {
        using var owner = ClientFor(await TestUsers.ApprovedAsync("owner@example.test"));
        using var other = ClientFor(await TestUsers.ApprovedAsync("other@example.test"));
        var exchange = await SignInPhoneAsync(owner);
        using var phone = PhoneWith(SecretOf(exchange));

        var response = await other.DeleteAsync($"/api/auth/device-sessions/{SessionIdOf(exchange)}");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await phone.GetAsync("/api/probes/ping")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Sessions_WhenAnonymous_ShouldReturn401()
    {
        (await AnonymousClient.GetAsync("/api/auth/device-sessions")).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await AnonymousClient.DeleteAsync($"/api/auth/device-sessions/{Guid.NewGuid()}")).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task CurrentSession_WhenDeletedByBearer_ShouldEnd()
    {
        var exchange = await SignInPhoneAsync(Client);
        using var phone = PhoneWith(SecretOf(exchange));

        var response = await phone.DeleteAsync("/api/auth/device-sessions/current");

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await phone.GetAsync("/api/probes/ping")).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task CurrentSession_WhenCookieCaller_ShouldReturn404()
    {
        var response = await Client.DeleteAsync("/api/auth/device-sessions/current");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await ErrorOf(response)).ShouldBe("no_device_session");
    }

    [Test]
    public async Task Bearer_WhenUsedWithinAMinute_ShouldNotMoveLastUsed()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("toucher@example.test"));
        var exchange = await SignInPhoneAsync(person);
        using var phone = PhoneWith(SecretOf(exchange));
        Clock.Advance(TimeSpan.FromSeconds(30));
        await phone.GetAsync("/api/probes/ping");
        var within = await LastUsedLabelAsync(person);
        Clock.Advance(TimeSpan.FromMinutes(5));

        await phone.GetAsync("/api/probes/ping");

        within.ShouldBe((await person.GetFromJsonAsync<JsonNode>("/api/auth/device-sessions"))!["devices"]![0]!["signedInLabel"]!.GetValue<string>());
        (await LastUsedLabelAsync(person)).ShouldNotBe(within);
    }

    private static async Task<string> LastUsedLabelAsync(HttpClient person)
        => (await person.GetFromJsonAsync<JsonNode>("/api/auth/device-sessions"))!["devices"]![0]!["lastUsedLabel"]!.GetValue<string>();
}
