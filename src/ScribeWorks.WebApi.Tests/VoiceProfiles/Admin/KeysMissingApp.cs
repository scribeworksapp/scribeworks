using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Time.Testing;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Tests.Auth;
using ScribeWorks.WebApi.Tests.VoiceProfiles.Kit;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Admin;

// A second app whose voice key folder can't be created (a path under a regular file), so IsKeyStoreReady is false on both
// providers with no test-only switch in the app.
public sealed class KeysMissingApp : IDisposable
{
    private const string ADMIN_EMAIL = "admin@example.test";

    private readonly string _dbPath = TestAppFactory.NewDatabasePath();

    private readonly string _blocker = Path.GetTempFileName();

    private readonly WebApplicationFactory<ApiMarker> _factory;

    public KeysMissingApp()
    {
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 1, 2, 3, 4, 5, TimeSpan.Zero));
        _factory = TestAppFactory.Create(_dbPath, ADMIN_EMAIL, clock, new Dictionary<string, string?> { [VoicePrints.KEYS_DIR_SETTING] = Path.Combine(_blocker, "keys") });
        Kit = new VoiceKit(_factory.Services);
        Admin = _factory.CreateClient();
    }

    public VoiceKit Kit { get; }

    public HttpClient Admin { get; }

    public static async Task<KeysMissingApp> StartAsync()
    {
        var app = new KeysMissingApp();
        var users = new TestUsers(app._factory.Services, ADMIN_EMAIL);
        app.Admin.DefaultRequestHeaders.Add(TestAuthHandler.HEADER, await users.AdminAsync());
        return app;
    }

    public Task<JsonNode> GetViewAsync() => Admin.GetFromJsonAsync<JsonNode>("/api/admin/voice-profiles")!;

    public Task<HttpResponseMessage> PutAsync(object body) => Admin.PutAsJsonAsync("/api/admin/voice-profiles", body);

    public void Dispose()
    {
        Admin.Dispose();
        _factory.Dispose();
        TestAppFactory.DeleteDatabase(_dbPath);
        File.Delete(_blocker);
    }
}
