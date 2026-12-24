using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Time.Testing;
using ScribeWorks.WebApi.Features.DeviceSessions;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Tests;
using ScribeWorks.WebApi.Tests.Agents.Data;

namespace ScribeWorks.WebApi.Tests.Agents.Settings;

// Settings › Agents copies SCRIBEWORKS_MCP_URL. The OAuth resource stays {public URL}/mcp.
[TestFixture]
public sealed class AdvertisedMcpUrlTests : AgentsDataFixture
{
    private const string PUBLIC = "https://scribe.example.test";

    private const string ADVERTISED = "https://mcp-gateway.example/scribe-works/mcp";

    protected override Dictionary<string, string?> ExtraConfig => new()
    {
        [DeviceSignIn.PUBLIC_URL_SETTING] = PUBLIC,
        [PublicUrls.MCP_URL_SETTING] = $"  {ADVERTISED}/  ",
    };

    [Test]
    public async Task GetAgents_WhenMcpUrlSet_ShouldCopyThatAddressAndLeaveTheResource()
    {
        var page = await Client.GetFromJsonAsync<JsonElement>("/api/agents");
        page.GetProperty("mcpUrl").GetString().ShouldBe(ADVERTISED);

        var metadata = await AnonymousClient.GetFromJsonAsync<JsonElement>("/.well-known/oauth-protected-resource");
        metadata.GetProperty("resource").GetString().ShouldBe($"{PUBLIC}/mcp");
    }

    [TestCase(null)]
    [TestCase("")]
    [TestCase("   ")]
    public void Advertised_WhenBlank_ShouldStayUnset(string? value)
    {
        PublicUrls.Advertised(value).ShouldBeNull();
    }

    [TestCase("https://mcp.example/mcp?x=1")]
    [TestCase("https://mcp.example/mcp#frag")]
    [TestCase("ftp://mcp.example/mcp")]
    [TestCase("mcp.example/mcp")]
    public void Advertised_WhenNotAnAddress_ShouldThrow(string value)
    {
        var error = Should.Throw<InvalidOperationException>(() => PublicUrls.Advertised(value));

        error.Message.ShouldContain(PublicUrls.MCP_URL_SETTING);
        error.Message.ShouldContain(value);
    }

    [Test]
    public void Advertised_WhenItHasAUserInfo_ShouldThrowWithoutEchoingIt()
    {
        var error = Should.Throw<InvalidOperationException>(() => PublicUrls.Advertised("https://user:secret@mcp.example/mcp"));

        error.Message.ShouldContain(PublicUrls.MCP_URL_SETTING);
        error.Message.ShouldNotContain("secret");
        error.Message.ShouldNotContain("user:");
    }

    [Test]
    public void Startup_WhenMcpUrlIsNotAnAddress_ShouldFailBeforeTheDatabaseExists()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            using var factory = TestAppFactory.Create(
                dbPath,
                "admin@example.test",
                new FakeTimeProvider(),
                new() { [PublicUrls.MCP_URL_SETTING] = "gateway.example/mcp" });

            var error = Should.Throw<Exception>(() => factory.Services);

            AllMessages(error).ShouldContain(PublicUrls.MCP_URL_SETTING);
            File.Exists(dbPath).ShouldBeFalse("a bad value must stop startup before the migrations create the database");
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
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
