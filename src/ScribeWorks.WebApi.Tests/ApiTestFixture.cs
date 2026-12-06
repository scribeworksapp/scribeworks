using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using ScribeWorks.WebApi.Tests.Auth;

namespace ScribeWorks.WebApi.Tests;

// Shared plumbing for black-box API fixtures: each fixture gets its own app (and temp SQLite file) and a client signed in as
// the bootstrap admin. Prerequisite data is created through the public API only, never by reaching into the database;
// the exceptions are TestUsers, which sets people up through IUserAccounts, and the summary helpers SummarySeed and
// SummaryProbe, which write and read the template and summary rows only the seeder or the worker produce.
public abstract class ApiTestFixture
{
    protected const string ADMIN_EMAIL = "admin@example.test";

    private string _dbPath = null!;
    private WebApplicationFactory<ApiMarker> _factory = null!;

    // The bootstrap admin (ADMIN_EMAIL).
    protected HttpClient Client { get; private set; } = null!;
    protected HttpClient AnonymousClient { get; private set; } = null!;
    protected internal WebApplicationFactory<ApiMarker> Factory => _factory;
    protected internal TestUsers TestUsers { get; private set; } = null!;
    protected string DbPath => _dbPath;

    // A fixed clock, so anything the API stamps or formats is assertable.
    protected internal FakeTimeProvider Clock { get; } = new(new DateTimeOffset(2026, 1, 2, 3, 4, 5, TimeSpan.Zero));

    protected virtual Dictionary<string, string?> ExtraConfig => [];

    // An outbound named client to fake at the HTTP boundary, by name.
    protected virtual Dictionary<string, HttpMessageHandler> NamedHandlers => [];

    // Any further service to swap on the test host after Program.cs has run.
    protected virtual Action<IServiceCollection>? ConfigureTestServices => null;

    // A fixture that tests the real clean-up engine overrides this; every other host runs PassThroughCleanupEngine.
    protected virtual bool WithRealCleanupEngine => false;

    [OneTimeSetUp]
    public async Task CreateAppAndClients()
    {
        _dbPath = TestAppFactory.NewDatabasePath();
        _factory = TestAppFactory.Create(_dbPath, ADMIN_EMAIL, Clock, ExtraConfig, NamedHandlers, ConfigureTestServices, WithRealCleanupEngine);
        TestUsers = new TestUsers(_factory.Services, ADMIN_EMAIL);
        AnonymousClient = _factory.CreateClient();
        Client = ClientFor(await TestUsers.AdminAsync());
    }

    [OneTimeTearDown]
    public void DisposeAppAndDeleteDatabase()
    {
        Client.Dispose();
        AnonymousClient.Dispose();
        _factory.Dispose();
        TestAppFactory.DeleteDatabase(_dbPath);
    }

    // A client signed in as the person with this email, through the Test scheme.
    protected HttpClient ClientFor(string email) => ClientFor(_factory, email);

    protected static HttpClient ClientFor(WebApplicationFactory<ApiMarker> factory, string email)
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add(TestAuthHandler.HEADER, email);
        return client;
    }
}
