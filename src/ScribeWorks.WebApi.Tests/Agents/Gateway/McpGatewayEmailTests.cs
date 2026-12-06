using ScribeWorks.WebApi.Infrastructure.Mcp;

namespace ScribeWorks.WebApi.Tests.Agents.Gateway;

[TestFixture]
public class McpGatewayEmailTests
{
    [Test]
    public void Parse_WhenSurroundedByWhitespace_ShouldTrimAndAccept()
    {
        McpGatewayEmail.Parse("  user@example.test  ").ShouldBe("user@example.test");
    }

    [TestCase("a@.")]
    [TestCase("a@x")]
    [TestCase("@x.com")]
    [TestCase("a@x..com")]
    [TestCase("a@-x.com")]
    [TestCase("<a@x.com>")]
    public void Parse_WhenAddressIsInvalid_ShouldReturnNull(string value)
    {
        McpGatewayEmail.Parse(value).ShouldBeNull();
    }
}