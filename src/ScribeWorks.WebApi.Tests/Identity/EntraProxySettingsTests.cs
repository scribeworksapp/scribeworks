using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Time.Testing;
using ScribeWorks.WebApi.Infrastructure.Identity.Entra;

namespace ScribeWorks.WebApi.Tests.Identity;

[TestFixture]
public class EntraProxySettingsTests
{
    private const string TENANT = "11111111-2222-3333-4444-555555555555";

    private const string CLIENT = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

    private const string SCOPE = "https://scribe-example.msappproxy.net/user_impersonation";

    private const string TENANT_SENTINEL = "tenant-sentinel-value";

    private const string CLIENT_SENTINEL = "client-sentinel-value";

    [Test]
    public void Parse_WhenUnset_ShouldBeOff()
    {
        var settings = EntraProxySettings.Parse(Config([]));

        settings.IsConfigured.ShouldBeFalse();
    }

    [Test]
    public void Parse_WhenAllSet_ShouldExposeValues()
    {
        var settings = EntraProxySettings.Parse(Config(FullConfig()));

        settings.IsConfigured.ShouldBeTrue();
        settings.TenantId.ShouldBe(Guid.Parse(TENANT));
        settings.ClientId.ShouldBe(Guid.Parse(CLIENT));
        settings.Scope.ShouldBe(SCOPE);
    }

    [TestCase(EntraProxySettings.TENANT_ID_KEY)]
    [TestCase(EntraProxySettings.CLIENT_ID_KEY)]
    [TestCase(EntraProxySettings.SCOPE_KEY)]
    public void Startup_WhenEntraPartlyConfigured_ShouldFailNamingTheMissingSetting(string missingKey)
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        var config = FullConfig();
        config.Remove(missingKey);
        try
        {
            using var factory = TestAppFactory.Create(dbPath, "admin@example.test", new FakeTimeProvider(), config);

            var error = Should.Throw<Exception>(() => factory.Services);

            var messages = AllMessages(error);
            messages.ShouldContain(missingKey);
            messages.ShouldNotContain(TENANT);
            messages.ShouldNotContain(CLIENT);
            messages.ShouldNotContain(SCOPE);
            File.Exists(dbPath).ShouldBeFalse("a bad value must stop startup before the migrations create the database");
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    [Test]
    public void Startup_WhenEntraTenantNotAGuid_ShouldFail()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        var config = FullConfig();
        config[EntraProxySettings.TENANT_ID_KEY] = TENANT_SENTINEL;
        try
        {
            using var factory = TestAppFactory.Create(dbPath, "admin@example.test", new FakeTimeProvider(), config);

            var error = Should.Throw<Exception>(() => factory.Services);

            var messages = AllMessages(error);
            messages.ShouldContain(EntraProxySettings.TENANT_ID_KEY);
            messages.ShouldNotContain(TENANT_SENTINEL);
            messages.ShouldNotContain(CLIENT);
            messages.ShouldNotContain(SCOPE);
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    [Test]
    public void Startup_WhenEntraClientNotAGuid_ShouldFail()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        var config = FullConfig();
        config[EntraProxySettings.CLIENT_ID_KEY] = CLIENT_SENTINEL;
        try
        {
            using var factory = TestAppFactory.Create(dbPath, "admin@example.test", new FakeTimeProvider(), config);

            var error = Should.Throw<Exception>(() => factory.Services);

            var messages = AllMessages(error);
            messages.ShouldContain(EntraProxySettings.CLIENT_ID_KEY);
            messages.ShouldNotContain(CLIENT_SENTINEL);
            messages.ShouldNotContain(TENANT);
            messages.ShouldNotContain(SCOPE);
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    [Test]
    public void Parse_WhenScopeHasWhitespace_ShouldNameScopeKey()
    {
        var config = FullConfig();
        config[EntraProxySettings.SCOPE_KEY] = "a b";

        var error = Should.Throw<InvalidOperationException>(() => EntraProxySettings.Parse(Config(config)));

        error.Message.ShouldContain(EntraProxySettings.SCOPE_KEY);
        error.Message.ShouldNotContain("a b");
    }

    [Test]
    public void Startup_WhenEntraScopeHasWhitespace_ShouldFailNamingScopeKey()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        var config = FullConfig();
        config[EntraProxySettings.SCOPE_KEY] = "scope has space";
        try
        {
            using var factory = TestAppFactory.Create(dbPath, "admin@example.test", new FakeTimeProvider(), config);

            var error = Should.Throw<Exception>(() => factory.Services);

            var messages = AllMessages(error);
            messages.ShouldContain(EntraProxySettings.SCOPE_KEY);
            messages.ShouldNotContain("scope has space");
            messages.ShouldNotContain(TENANT);
            messages.ShouldNotContain(CLIENT);
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    private static Dictionary<string, string?> FullConfig() => new()
    {
        [EntraProxySettings.TENANT_ID_KEY] = TENANT,
        [EntraProxySettings.CLIENT_ID_KEY] = CLIENT,
        [EntraProxySettings.SCOPE_KEY] = SCOPE,
    };

    private static IConfiguration Config(Dictionary<string, string?> values)
    {
        var builder = new ConfigurationBuilder();
        builder.AddInMemoryCollection(values);
        return builder.Build();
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
