using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Time.Testing;
using ScribeWorks.WebApi.Infrastructure.Mcp;
using ScribeWorks.WebApi.Tests;

namespace ScribeWorks.WebApi.Tests.Agents.Gateway;

[TestFixture]
public class McpGatewayAgentSettingsTests
{
    [TestCase(null)]
    [TestCase("")]
    [TestCase("   ")]
    public void Settings_WhenAgentsBlank_ShouldBeOff(string? value)
    {
        new McpGatewaySettings(Config(value)).Agents.Count.ShouldBe(0);
    }

    [Test]
    public void Settings_WhenAgentsValid_ShouldMapNamesToEmails()
    {
        var settings = new McpGatewaySettings(Config("meeting-router=joel@example.test, other=a@b.com"));
        settings.Agents.Count.ShouldBe(2);
        settings.Agents["meeting-router"].ShouldBe("joel@example.test");
        settings.Agents["other"].ShouldBe("a@b.com");
    }

    [TestCase("meeting-router")]
    [TestCase("=joel@example.test")]
    [TestCase("meeting-router=")]
    public void Settings_WhenPairMalformed_ShouldThrowNamingTheKey(string value)
    {
        var error = Should.Throw<InvalidOperationException>(() => new McpGatewaySettings(Config(value)));
        error.Message.ShouldContain(McpGatewaySettings.AgentsKey);
    }

    [Test]
    public void Settings_WhenEmailUnusable_ShouldThrowNamingTheKey()
    {
        var error = Should.Throw<InvalidOperationException>(() =>
            new McpGatewaySettings(Config("meeting-router=not-an-email")));
        error.Message.ShouldContain(McpGatewaySettings.AgentsKey);
        error.Message.ShouldContain("meeting-router");
        error.Message.ShouldNotContain("not-an-email");
    }

    [Test]
    public void Settings_WhenNameRepeated_ShouldThrowNamingTheKey()
    {
        var error = Should.Throw<InvalidOperationException>(() =>
            new McpGatewaySettings(Config("meeting-router=a@b.com, meeting-router=c@d.com")));
        error.Message.ShouldContain(McpGatewaySettings.AgentsKey);
    }

    [Test]
    public void Startup_WhenAgentsMalformed_ShouldFailBeforeTheDatabaseExists()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            using var factory = TestAppFactory.Create(
                dbPath,
                "admin@example.test",
                new FakeTimeProvider(),
                new() { [McpGatewaySettings.AgentsKey] = "not-a-pair" });

            var error = Should.Throw<Exception>(() => factory.Services);

            AllMessages(error).ShouldContain(McpGatewaySettings.AgentsKey);
            File.Exists(dbPath).ShouldBeFalse("a bad value must stop startup before the migrations create the database");
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    private static IConfiguration Config(string? agents)
        => new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { [McpGatewaySettings.AgentsKey] = agents })
            .Build();

    private static string AllMessages(Exception error)
    {
        var messages = new List<string>();
        for (var current = error; current != null; current = current.InnerException)
        {
            messages.Add(current.Message);
        }
        return string.Join(' ', messages);
    }
}
