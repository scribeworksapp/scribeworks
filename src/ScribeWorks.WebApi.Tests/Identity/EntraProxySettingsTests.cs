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

            AllMessages(error).ShouldContain(missingKey);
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
        config[EntraProxySettings.TENANT_ID_KEY] = "not-a-guid";
        try
        {
            using var factory = TestAppFactory.Create(dbPath, "admin@example.test", new FakeTimeProvider(), config);

            var error = Should.Throw<Exception>(() => factory.Services);

            AllMessages(error).ShouldContain(EntraProxySettings.TENANT_ID_KEY);
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    [Test]
    public void Startup_WhenEntraConfigured_ShouldNotEchoValuesInErrors()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        var config = FullConfig();
        config[EntraProxySettings.CLIENT_ID_KEY] = "not-a-guid";
        try
        {
            using var factory = TestAppFactory.Create(dbPath, "admin@example.test", new FakeTimeProvider(), config);

            var error = Should.Throw<Exception>(() => factory.Services);

            var messages = AllMessages(error);
            messages.ShouldNotContain(TENANT);
            messages.ShouldNotContain(CLIENT);
            messages.ShouldNotContain(SCOPE);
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