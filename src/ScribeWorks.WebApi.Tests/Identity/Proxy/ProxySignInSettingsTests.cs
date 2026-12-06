using Microsoft.Extensions.Configuration;
using ScribeWorks.WebApi.Infrastructure.Identity.Google;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

namespace ScribeWorks.WebApi.Tests.Identity.Proxy;

[TestFixture]
public class ProxySignInSettingsTests
{
    [Test]
    public void Parse_WhenTokenAndEmailHeadersBothSet_ShouldFailNamingBoth()
    {
        var configuration = Config(new()
        {
            [ProxySignInSettings.TOKEN_HEADER_KEY] = "Authorization",
            [ProxySignInSettings.EMAIL_HEADER_KEY] = "Remote-Email",
        });

        var exception = Should.Throw<InvalidOperationException>(() => ProxySignInSettings.Parse(configuration));

        exception.Message.ShouldContain(ProxySignInSettings.TOKEN_HEADER_KEY);
        exception.Message.ShouldContain(ProxySignInSettings.EMAIL_HEADER_KEY);
    }

    [TestCase(GoogleSignInSettings.CLIENT_ID_KEY)]
    [TestCase(GoogleSignInSettings.CLIENT_SECRET_KEY)]
    public void Parse_WhenProxyAndGoogleBothSet_ShouldFail(string googleKey)
    {
        var configuration = Config(new() { [ProxySignInSettings.EMAIL_HEADER_KEY] = "Remote-Email", [googleKey] = "secret-value" });

        var exception = Should.Throw<InvalidOperationException>(() => ProxySignInSettings.Parse(configuration));

        exception.Message.ShouldContain(ProxySignInSettings.EMAIL_HEADER_KEY);
        exception.Message.ShouldNotContain("secret-value");
    }

    [Test]
    public void Parse_WhenRequireApprovalIsNotABool_ShouldFail()
    {
        var configuration = Config(new()
        {
            [ProxySignInSettings.EMAIL_HEADER_KEY] = "Remote-Email",
            [ProxySignInSettings.REQUIRE_APPROVAL_KEY] = "maybe",
        });

        var exception = Should.Throw<InvalidOperationException>(() => ProxySignInSettings.Parse(configuration));

        exception.Message.ShouldContain(ProxySignInSettings.REQUIRE_APPROVAL_KEY);
        exception.Message.ShouldNotContain("maybe");
    }

    [Test]
    public void Parse_WhenNothingSet_ShouldBeOff()
    {
        var settings = ProxySignInSettings.Parse(Config(new() { [ProxySignInSettings.SIGN_OUT_URL_KEY] = "/signout" }));

        settings.Mode.ShouldBe(ProxySignInMode.Off);
        settings.IsConfigured.ShouldBeFalse();
    }

    [Test]
    public void Parse_WhenEmailHeaderOnly_ShouldBeHeaderModeWithDefaults()
    {
        var settings = ProxySignInSettings.Parse(Config(new() { [ProxySignInSettings.EMAIL_HEADER_KEY] = "Remote-Email" }));

        settings.Mode.ShouldBe(ProxySignInMode.Header);
        settings.Name.ShouldBe("Company sign-in");
        settings.RequireApproval.ShouldBeFalse();
    }

    [Test]
    public void Parse_WhenNameAndRequireApprovalSet_ShouldReadThem()
    {
        var settings = ProxySignInSettings.Parse(Config(new()
        {
            [ProxySignInSettings.EMAIL_HEADER_KEY] = "Remote-Email",
            [ProxySignInSettings.NAME_KEY] = "Acme sign-in",
            [ProxySignInSettings.REQUIRE_APPROVAL_KEY] = "true",
        }));

        settings.Name.ShouldBe("Acme sign-in");
        settings.RequireApproval.ShouldBeTrue();
    }

    [Test]
    public void Parse_WhenTokenHeaderHasNoIssuer_ShouldFailNamingTheIssuer()
    {
        var exception = Should.Throw<InvalidOperationException>(
            () => ProxySignInSettings.Parse(Config(new() { [ProxySignInSettings.TOKEN_HEADER_KEY] = "Authorization" })));

        exception.Message.ShouldContain(ProxySignInSettings.ISSUER_KEY);
    }

    [Test]
    public void Parse_WhenIssuerIsNotHttpsOrLoopback_ShouldFailWithoutEchoingIt()
    {
        var configuration = Config(new()
        {
            [ProxySignInSettings.TOKEN_HEADER_KEY] = "Authorization",
            [ProxySignInSettings.ISSUER_KEY] = "http://login.example.com",
        });

        var exception = Should.Throw<InvalidOperationException>(() => ProxySignInSettings.Parse(configuration));

        exception.Message.ShouldContain(ProxySignInSettings.ISSUER_KEY);
        exception.Message.ShouldNotContain("login.example.com");
    }

    [Test]
    public void Parse_WhenIssuerIsHttpToLoopback_ShouldBeTokenMode()
    {
        var settings = ProxySignInSettings.Parse(Config(new()
        {
            [ProxySignInSettings.TOKEN_HEADER_KEY] = "Authorization",
            [ProxySignInSettings.ISSUER_KEY] = "http://localhost:9000",
        }));

        settings.Mode.ShouldBe(ProxySignInMode.Token);
        settings.EmailClaim.ShouldBe("email");
        settings.NameClaim.ShouldBe("name");
    }

    [Test]
    public void Parse_WhenSignOutUrlHasCredentials_ShouldFailWithoutEchoingThem()
    {
        var configuration = Config(new()
        {
            [ProxySignInSettings.EMAIL_HEADER_KEY] = "Remote-Email",
            [ProxySignInSettings.SIGN_OUT_URL_KEY] = "https://user:pass@login.example.com/signout",
        });

        var exception = Should.Throw<InvalidOperationException>(() => ProxySignInSettings.Parse(configuration));

        exception.Message.ShouldContain(ProxySignInSettings.SIGN_OUT_URL_KEY);
        exception.Message.ShouldNotContain("user:pass");
    }

    private static IConfiguration Config(Dictionary<string, string?> values) => new ConfigurationBuilder().AddInMemoryCollection(values).Build();
}
