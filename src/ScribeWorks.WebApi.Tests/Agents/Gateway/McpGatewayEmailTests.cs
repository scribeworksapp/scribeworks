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

    [Test]
    public void Parse_WhenLocalPartUsesDotsAndPlusTag_ShouldAccept()
    {
        McpGatewayEmail.Parse("first.last+tag@example.com").ShouldBe("first.last+tag@example.com");
    }

    [TestCase("a@.")]
    [TestCase("a@x")]
    [TestCase("@x.com")]
    [TestCase("a@x..com")]
    [TestCase("a@-x.com")]
    [TestCase("<a@x.com>")]
    [TestCase(".user@example.com")]
    [TestCase("user.@example.com")]
    [TestCase("user..name@example.com")]
    public void Parse_WhenAddressIsInvalid_ShouldReturnNull(string value)
    {
        McpGatewayEmail.Parse(value).ShouldBeNull();
    }
}