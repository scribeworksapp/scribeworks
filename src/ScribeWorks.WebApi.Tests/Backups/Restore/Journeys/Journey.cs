using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Time.Testing;
using ModelContextProtocol.Client;
using ModelContextProtocol.Protocol;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Agents.Connections;
using ScribeWorks.WebApi.Features.Agents.OAuth.Stores;
using ScribeWorks.WebApi.Features.Backups.Settings;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Infrastructure.Identity.Password;
using ScribeWorks.WebApi.Tests.Ai.Providers;
using ScribeWorks.WebApi.Tests.Backups.Admin;
using ScribeWorks.WebApi.Tests.Backups.Copying.Audio;
using ScribeWorks.WebApi.Tests.Backups.Support;
using ScribeWorks.WebApi.Tests.Summaries.Settings;
using ShipLean.Backups;
using ShipLean.Backups.Schedule;

namespace ScribeWorks.WebApi.Tests.Backups.Restore.Journeys;

// What a journey does on a server before it is lost, and asks of the one that takes its place. Everything goes through
// the API.
internal static class Journey
{
    public const string PERSON_EMAIL = "person@example.test";

    public const string PASSWORD = "the person's own password";

    public const string WORD = "zanzibar";

    public const string PROVIDER_KEY = "example-provider-key-3f9a";

    // A server with every part of a backup real. The account that signs in with a password is the person.
    public static Task<BackupsTestHost> StartAsync(
        Dictionary<string, string?>? extraConfig = null, Action<IServiceCollection>? configureServices = null)
    {
        var config = new Dictionary<string, string?>(extraConfig ?? []);
        AddAccount(config);
        return BackupsTestHost.StartAsync(BackupParts.All, config, configureServices);
    }

    public static void AddAccount(Dictionary<string, string?> config)
    {
        config[TestAccountSettings.EMAIL_KEY] = PERSON_EMAIL;
        config[TestAccountSettings.PASSWORD_KEY] = PASSWORD;
    }

    // Moves the server's clock until something has happened. The schedule sleeps for at most a minute of that clock, and a
    // small step at a time wakes it without reaching the next day's run.
    public static async Task TickUntilAsync(FakeTimeProvider clock, Func<Task<bool>> done)
    {
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        while (!await done())
        {
            clock.Advance(TimeSpan.FromSeconds(15));
            await Task.Delay(TimeSpan.FromMilliseconds(20), deadline.Token);
        }
    }

    // The test host takes the schedule service out. This puts it back, and counts the config reads that show it looked.
    public static void KeepSchedule(IServiceCollection services, Action<CountingConfigReader> created)
    {
        services.AddHostedService<BackupScheduleService>();
        services.RemoveAll<IBackupConfigReader>();
        services.AddSingleton<IBackupConfigReader>(provider =>
        {
            var reader = new CountingConfigReader(new BackupConfigReader(provider.GetRequiredService<IServiceScopeFactory>()));
            created(reader);
            return reader;
        });
    }

    // Stands in for OpenRouter, and records the key it was asked with.
    public static void UseOpenRouter(IServiceCollection services, FakeLlmHandler openRouter) =>
        services.AddHttpClient(LlmClientSetup.HTTP_CLIENT_NAME).ConfigurePrimaryHttpMessageHandler(() => openRouter);

    public static FakeLlmHandler OpenRouter()
    {
        var handler = new FakeLlmHandler();
        ProviderStubs.RespondKey(handler, HttpStatusCode.OK);
        return handler;
    }

    // A browser that holds this cookie and no other.
    public static HttpClient Browser(WebApplicationFactory<ApiMarker> server, string? cookie)
    {
        var browser = server.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false, HandleCookies = false });
        if (cookie != null)
        {
            browser.DefaultRequestHeaders.Add("Cookie", cookie);
        }

        return browser;
    }

    public static async Task<Person> FillAsync(BackupsTestHost host)
    {
        using var signIn = Browser(host.Factory, null);
        using var signedIn = await signIn.PostAsJsonAsync(
            "/api/auth/password", new { email = PERSON_EMAIL, password = PASSWORD, returnTo = "/" });
        signedIn.StatusCode.ShouldBe(HttpStatusCode.OK, await signedIn.Content.ReadAsStringAsync());
        var cookie = signedIn.Headers.GetValues("Set-Cookie")
            .Single(value => value.StartsWith("scribeworks-session=", StringComparison.Ordinal)).Split(';')[0];
        using var browser = Browser(host.Factory, cookie);

        var first = await CreateAsync(browser, $"We meet in {WORD} next spring.");
        byte[] firstAudio = [.. "first recording "u8, .. Guid.NewGuid().ToByteArray()];
        await RecordingUploads.PutAsync(browser, first, new MemoryStream(firstAudio));
        byte[] secondAudio = [.. "second recording "u8, .. Guid.NewGuid().ToByteArray()];
        var second = await RecordingUploads.AddAsync(browser, secondAudio);

        var provider = await host.Client.PostAsJsonAsync("/api/settings/ai/providers", new JsonObject
        {
            ["kind"] = "openrouter",
            ["name"] = "OpenRouter",
            ["baseUrl"] = "https://openrouter.ai/api/v1",
            ["apiKey"] = PROVIDER_KEY,
            ["where"] = "cloud",
            ["models"] = new JsonArray(),
        });
        provider.StatusCode.ShouldBe(HttpStatusCode.OK, await provider.Content.ReadAsStringAsync());
        var providerId = (await provider.Content.ReadFromJsonAsync<JsonNode>())!["id"]!.GetValue<Guid>();

        return new Person(cookie, await ConnectAgentAsync(host), first, firstAudio, second, secondAudio, providerId);
    }

    private static async Task<Guid> CreateAsync(HttpClient browser, string words)
    {
        var request = new CreateRecordingRequest(
            "plaud",
            "Recorder",
            Guid.NewGuid().ToString("N"),
            "Planning",
            new DateTimeOffset(2026, 12, 5, 7, 15, 0, TimeSpan.Zero),
            60_000,
            "Pixel 9",
            "en",
            "whisper-small",
            [new SegmentInput(0, 4200, words)],
            CopiedAt: null,
            TranscribedAt: null);
        var response = await browser.PostAsJsonAsync("/api/recordings", request);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<CreateRecordingResponse>())!.Id;
    }

    // Back up now, as the page does it, and the run's row once it has ended.
    public static async Task<BackupRun> BackUpNowAsync(BackupsTestHost host)
    {
        var response = await host.Client.PostAsync($"{BackupsApi.API}/run", null);
        response.StatusCode.ShouldBe(HttpStatusCode.Accepted, await response.Content.ReadAsStringAsync());
        await host.WaitUntilIdleAsync();
        var run = (await host.Services.GetRequiredService<IBackupRunStore>().RecentAsync(1, CancellationToken.None))[0];
        run.State.ShouldBe(BackupRunState.Succeeded, run.Error);
        return run;
    }

    public static async Task<byte[]> AudioAsync(HttpClient browser, Guid id)
    {
        using var response = await browser.GetAsync($"/api/recordings/{id}/audio");
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return await response.Content.ReadAsByteArrayAsync();
    }

    // Transcripts are searched over MCP, so the person's agent asks.
    public static async Task ShouldFindByWordAsync(WebApplicationFactory<ApiMarker> server, string agentToken, Guid id)
    {
        var transport = new HttpClientTransport(
            new HttpClientTransportOptions
            {
                Endpoint = new Uri("http://localhost/mcp"),
                AdditionalHeaders = new Dictionary<string, string> { ["Authorization"] = $"Bearer {agentToken}" },
            },
            server.CreateClient(),
            ownsHttpClient: true);
        await using var agent = await McpClient.CreateAsync(transport);

        var found = await SearchAsync(agent, WORD);
        found.ShouldContain(id.ToString());
        found.ShouldContain("transcript");
        (await SearchAsync(agent, "timbuktu")).ShouldNotContain(id.ToString());
    }

    private static async Task<string> SearchAsync(McpClient agent, string query)
    {
        var result = await agent.CallToolAsync("search_recordings", new Dictionary<string, object?> { ["query"] = query });
        var text = string.Concat(result.Content.OfType<TextContentBlock>().Select(block => block.Text));
        result.IsError.ShouldNotBe(true, text);
        return text + result.StructuredContent?.ToString();
    }

    // What allowing an agent leaves behind, made with the app's own services.
    private static async Task<string> ConnectAgentAsync(BackupsTestHost host)
    {
        using var scope = host.Services.CreateScope();
        var services = scope.ServiceProvider;
        var user = await services.GetRequiredService<IUserAccounts>().SignInAsync(PERSON_EMAIL, "person", null);
        var client = await services.GetRequiredService<IOAuthClients>().RegisterAsync(
            new ClientRegistration("Agent", "https://agent.example.test", ["https://agent.example.test/callback"]));
        var connection = await services.GetRequiredService<IAgentConnections>().CreateAsync(user.Id, client.ClientId, "read");
        return (await services.GetRequiredService<IAgentTokens>().IssueAsync(connection.Id)).AccessToken;
    }

    public static async Task<(int Prints, int Parts)> VoiceRowsAsync(IServiceProvider services)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return (await db.VoiceProfiles.CountAsync(), await db.VoiceEnrolmentChunks.CountAsync());
    }

    public static string CopyFolder(string from, string to)
    {
        Directory.CreateDirectory(to);
        foreach (var file in Directory.EnumerateFiles(from, "*", SearchOption.AllDirectories))
        {
            var target = Path.Combine(to, Path.GetRelativePath(from, file));
            Directory.CreateDirectory(Path.GetDirectoryName(target)!);
            File.Copy(file, target);
        }

        return to;
    }
}
