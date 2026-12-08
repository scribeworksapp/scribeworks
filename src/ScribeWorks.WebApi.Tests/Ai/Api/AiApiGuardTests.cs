using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Tests.DeviceSessions;

namespace ScribeWorks.WebApi.Tests.Ai.Api;

[TestFixture]
public class AiApiGuardTests : DeviceSignInFixture
{
    private const string MEMBER = "guard-member@example.test";

    [OneTimeSetUp]
    public async Task ApproveMember() => await TestUsers.ApprovedAsync(MEMBER);

    [Test]
    public async Task Writes_WhenMember_Should403()
    {
        using var member = ClientFor(MEMBER);
        var id = Guid.NewGuid();
        var model = new { providerId = id, modelId = "m" };
        var provider = new { name = "n", baseUrl = "http://localhost:1/v1", apiKey = (string?)null, where = "local", models = new[] { new { modelId = "m" } } };

        var responses = new[]
        {
            await member.PutAsJsonAsync("/api/settings/ai/tasks/summary", new { model, fallback = (object?)null }),
            await member.PutAsJsonAsync("/api/settings/ai/privacy", new { denyDataCollection = false }),
            await member.PostAsJsonAsync("/api/settings/ai/providers", provider),
            await member.PutAsJsonAsync($"/api/settings/ai/providers/{id}", provider),
            await member.DeleteAsync($"/api/settings/ai/providers/{id}"),
            await member.PostAsJsonAsync("/api/settings/ai/discover", new { kind = "local", baseUrl = "http://localhost:1/v1" }),
            await member.PostAsJsonAsync("/api/settings/ai/openrouter/check", new { apiKey = "k" }),
        };

        responses.Select(r => r.StatusCode).ShouldAllBe(s => s == HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task Models_WhenMember_Should403()
    {
        using var member = ClientFor(MEMBER);

        var responses = new[]
        {
            await member.GetAsync("/api/settings/ai/models"),
            await member.GetAsync("/api/settings/ai/samples"),
            await member.PostAsJsonAsync("/api/settings/ai/models/test", new { model = new { providerId = Guid.NewGuid(), modelId = "m" }, task = "summary", recordingId = Guid.NewGuid() }),
        };

        responses.Select(r => r.StatusCode).ShouldAllBe(s => s == HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task RecordingAi_WhenNotOwner_Should404()
    {
        using var member = ClientFor(MEMBER);
        var recordingId = await AiApiTestData.CreateRecordingAsync(Client, "guard-not-owner");

        var response = await member.GetAsync($"/api/recordings/{recordingId}/ai");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task RecordingAi_WhenOwnerDeviceSession_Should200()
    {
        var recordingId = await AiApiTestData.CreateRecordingAsync(Client, "guard-owner-phone");
        using var phone = PhoneWith(SecretOf(await SignInPhoneAsync(Client)));

        var response = await phone.GetAsync($"/api/recordings/{recordingId}/ai");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Settings_WhenDeviceSessionOfAnAdmin_ShouldBeReadOnly()
    {
        using var phone = PhoneWith(SecretOf(await SignInPhoneAsync(Client)));

        var onPhone = await AiApiTestData.JsonOf(await phone.GetAsync("/api/settings/ai"));
        var inBrowser = await AiApiTestData.JsonOf(await Client.GetAsync("/api/settings/ai"));

        onPhone!["isAdmin"]!.GetValue<bool>().ShouldBeFalse();
        onPhone["providers"]!.AsArray().ShouldBeEmpty();
        inBrowser!["isAdmin"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public async Task Alerts_WhenMember_ShouldReturnEmpty()
    {
        // The stub used to hand an admin the golden list; the real alerts need something broken to report.
        await new Kit.AiKit(Factory.Services, Clock).ProviderAsync(p => p.Status = Features.Ai.Data.ProviderStatus.Unreachable);
        using var member = ClientFor(MEMBER);
        using var phone = PhoneWith(SecretOf(await SignInPhoneAsync(Client)));

        var forMember = await AiApiTestData.JsonOf(await member.GetAsync("/api/settings/ai/alerts"));
        var forDeviceSession = await AiApiTestData.JsonOf(await phone.GetAsync("/api/settings/ai/alerts"));
        var forAdmin = await AiApiTestData.JsonOf(await Client.GetAsync("/api/settings/ai/alerts"));

        forMember!.AsArray().ShouldBeEmpty();
        forDeviceSession!.AsArray().ShouldBeEmpty();
        forAdmin!.AsArray().ShouldNotBeEmpty();
    }

    [Test]
    public async Task Usage_WhenMember_ShouldBeScopedToMine()
    {
        using var member = ClientFor(MEMBER);

        var forMember = await AiApiTestData.JsonOf(await member.GetAsync("/api/settings/usage"));
        var forAdmin = await AiApiTestData.JsonOf(await Client.GetAsync("/api/settings/usage"));

        forMember!["scope"]!.GetValue<string>().ShouldBe("mine");
        forMember["byPerson"]!.AsArray().ShouldBeEmpty();
        forAdmin!["scope"]!.GetValue<string>().ShouldBe("server");
    }
}
