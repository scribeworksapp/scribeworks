using System.Net;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Tools;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;
using ScribeWorks.WebApi.Tests.Agents.Mcp;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Agents.Tools;

// get_audio_link against real data: the link it gives is the webhook fetch link sealed for agents (SCR-1540).
[TestFixture]
[CancelAfter(60000)]
public class AudioLinkToolTests : ToolsFixture
{
    private static readonly byte[] Audio = [1, 2, 3, 4, 5, 6];

    [Test]
    public async Task GetAudioLink_WhenAudioIsStored_ShouldGiveALinkThatDownloadsItWithNoSignIn()
    {
        var (person, agent) = await PersonWithAgentAsync("audio-link@example.test", "read");
        await using var _ = agent;
        var id = await UploadWithAudioAsync(person, "Weekly team sync");

        var (isError, json) = await agent.CallToolAsync(GetAudioLinkTool.NAME, new { recording = id });

        isError.ShouldBeFalse();
        ContractShape.AssertMatches(Node(json), "mcp/get-audio-link.json");
        json.GetProperty("id").GetGuid().ShouldBe(id);
        json.GetProperty("contentType").GetString().ShouldBe("audio/ogg");
        json.GetProperty("fileName").GetString().ShouldBe("Weekly team sync.ogg");
        json.GetProperty("durationMs").GetInt64().ShouldBeGreaterThan(0);
        json.GetProperty("expiresAt").GetDateTimeOffset().ShouldBe(Clock.GetUtcNow().AddHours(1));
        var link = json.GetProperty("link").GetString()!;
        link.ShouldStartWith($"{PUBLIC}/api/hooks/fetch/");

        var response = await AnonymousClient.GetAsync(link[PUBLIC.Length..]);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        response.Content.Headers.ContentType!.MediaType.ShouldBe("audio/ogg");
        (await response.Content.ReadAsByteArrayAsync()).ShouldBe(Audio);
    }

    [Test]
    public async Task GetAudioLink_AfterAnHour_ShouldStopWorking()
    {
        var (person, agent) = await PersonWithAgentAsync("audio-link-hour@example.test", "read");
        await using var _ = agent;
        var path = await LinkPathAsync(agent, await UploadWithAudioAsync(person, "Hour"));

        Clock.Advance(TimeSpan.FromHours(1) - TimeSpan.FromSeconds(1));
        (await AnonymousClient.GetAsync(path)).StatusCode.ShouldBe(HttpStatusCode.OK);

        Clock.Advance(TimeSpan.FromSeconds(2));
        (await AnonymousClient.GetAsync(path)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task GetAudioLink_WhenTheRecordingIsLeftOutOfWebhooks_ShouldStillWork()
    {
        var (person, agent) = await PersonWithAgentAsync("audio-link-optout@example.test", "read");
        await using var _ = agent;
        var id = await UploadWithAudioAsync(person, "Opted out");
        var webhookPath = WebhookPath(id);
        await SetSendToWebhooksAsync(id, false);

        var agentPath = await LinkPathAsync(agent, id);

        (await AnonymousClient.GetAsync(agentPath)).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await AnonymousClient.GetAsync(webhookPath)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task GetAudioLink_WhenTheRecordingIsDeletedAfterwards_ShouldStopWorking()
    {
        var (person, agent) = await PersonWithAgentAsync("audio-link-deleted@example.test", "read");
        await using var _ = agent;
        var id = await UploadWithAudioAsync(person, "Deleted");
        var path = await LinkPathAsync(agent, id);

        (await person.DeleteAsync($"/api/recordings/{id}")).EnsureSuccessStatusCode();

        (await AnonymousClient.GetAsync(path)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task GetAudioLink_OtherPersonsOrUnknownRecording_ShouldSayNoRecordingWithThatId()
    {
        var (_, agent) = await PersonWithAgentAsync("audio-link-stranger@example.test", "read");
        await using var _ = agent;
        var owner = ClientFor(await TestUsers.ApprovedAsync("audio-link-owner@example.test"));
        var theirs = await UploadWithAudioAsync(owner, "Theirs");

        foreach (var id in new[] { theirs.ToString(), Guid.NewGuid().ToString(), "not-a-guid" })
        {
            var (isError, message) = await agent.CallToolAsync(GetAudioLinkTool.NAME, new { recording = id });

            isError.ShouldBeTrue();
            message.GetString().ShouldBe(NO_RECORDING);
        }
    }

    [Test]
    public async Task GetAudioLink_WhenNoAudioIsStored_ShouldBeAToolError()
    {
        var (person, agent) = await PersonWithAgentAsync("audio-link-none@example.test", "read");
        await using var _ = agent;
        var id = await UploadAsync(person, "No audio", [Line(1, "Hello")]);

        var (isError, message) = await agent.CallToolAsync(GetAudioLinkTool.NAME, new { recording = id });

        isError.ShouldBeTrue();
        message.GetString().ShouldBe("This recording has no audio stored, so there is no link to give.");
    }

    [Test]
    public async Task WebhookLinks_ShouldStillLast24Hours()
    {
        var id = Guid.NewGuid();
        using var scope = Factory.Services.CreateScope();
        var links = scope.ServiceProvider.GetRequiredService<IFetchLinks>();

        var link = links.Issue(FetchLinks.AUDIO, id);

        link.ExpiresAt.ShouldBe(Clock.GetUtcNow().AddHours(24));
        Clock.Advance(TimeSpan.FromHours(24) - TimeSpan.FromSeconds(1));
        links.Read(link.Token).ShouldBe(new FetchTarget(FetchLinks.AUDIO, id, ForAgent: false));
        Clock.Advance(TimeSpan.FromSeconds(2));
        links.Read(link.Token).ShouldBeNull();
    }

    [Test]
    public void AgentAndWebhookTokens_ShouldNeverReadAsEachOther()
    {
        var id = Guid.NewGuid();
        using var scope = Factory.Services.CreateScope();
        var links = scope.ServiceProvider.GetRequiredService<IFetchLinks>();
        var protection = scope.ServiceProvider.GetRequiredService<IDataProtectionProvider>();
        var agent = links.IssueForAgent(id);
        var webhook = links.Issue(FetchLinks.AUDIO, id);

        links.Read(agent.Token).ShouldBe(new FetchTarget(FetchLinks.AUDIO, id, ForAgent: true));
        links.Read(webhook.Token).ShouldBe(new FetchTarget(FetchLinks.AUDIO, id, ForAgent: false));
        Should.Throw<System.Security.Cryptography.CryptographicException>(() => protection.CreateProtector("webhook-fetch").Unprotect(agent.Token));
        Should.Throw<System.Security.Cryptography.CryptographicException>(() => protection.CreateProtector("agent-fetch").Unprotect(webhook.Token));
    }

    [Test]
    public void AgentLinks_ShouldCarryOnlyAudio()
    {
        var id = Guid.NewGuid();
        using var scope = Factory.Services.CreateScope();
        var protection = scope.ServiceProvider.GetRequiredService<IDataProtectionProvider>();
        var links = scope.ServiceProvider.GetRequiredService<IFetchLinks>();
        var expiry = Clock.GetUtcNow().AddHours(1).ToUnixTimeSeconds();
        var transcript = protection.CreateProtector("agent-fetch").Protect($"{FetchLinks.TRANSCRIPT}|{id:D}|{expiry}");

        links.Read(transcript).ShouldBeNull();
    }

    private static async Task<Guid> UploadWithAudioAsync(HttpClient person, string title)
    {
        var id = await UploadAsync(person, title, [Line(1, "Hello")]);
        (await PutAudioAsync(person, id, Audio, "audio/ogg")).EnsureSuccessStatusCode();
        return id;
    }

    private async Task<string> LinkPathAsync(McpTestClient agent, Guid id)
    {
        var (isError, json) = await agent.CallToolAsync(GetAudioLinkTool.NAME, new { recording = id });
        isError.ShouldBeFalse();
        return json.GetProperty("link").GetString()![PUBLIC.Length..];
    }

    // A link as a webhook delivery would carry it.
    private string WebhookPath(Guid id)
    {
        using var scope = Factory.Services.CreateScope();
        return $"/api/hooks/fetch/{scope.ServiceProvider.GetRequiredService<IFetchLinks>().Issue(FetchLinks.AUDIO, id).Token}";
    }

    private async Task SetSendToWebhooksAsync(Guid id, bool value)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.Recordings.SingleAsync(r => r.Id == id)).SendToWebhooks = value;
        await db.SaveChangesAsync();
    }
}
