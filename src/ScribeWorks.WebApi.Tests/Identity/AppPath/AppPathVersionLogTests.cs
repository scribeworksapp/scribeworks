using System.Net;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Tests.DeviceSessions;

namespace ScribeWorks.WebApi.Tests.Identity.PhonePath;

// K7: the phone sends X-App-Version and the server logs it, nothing more. A header is text anyone can send.
[TestFixture]
public class AppPathVersionLogTests : DeviceSignInFixture
{
    private readonly CapturedLogs _logs = new();

    // Serilog owns the logger factory and forwards to no other provider, so the test host swaps in a plain factory over the capture.
    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.RemoveAll<ILoggerFactory>();
        services.AddSingleton<ILoggerFactory>(_ => new LoggerFactory([_logs]));
    };

    private static string Category => typeof(AppPathMiddleware).FullName!;

    private IEnumerable<CapturedLine> PhoneLines => _logs.Lines.Where(line => line.Category == Category);

    public static IEnumerable<TestCaseData> JunkVersions =>
    [
        new TestCaseData("1.2.3\nforged line").SetName("a newline"),
        new TestCaseData("1.2.3\n").SetName("a trailing newline"),
        new TestCaseData(new string('9', 5000)).SetName("5,000 characters"),
        new TestCaseData("<script>alert(1)</script>").SetName("a script tag"),
        new TestCaseData("12345.0.0").SetName("too many digits"),
    ];

    [Test]
    public async Task AppRequest_WhenVersionIsSent_ShouldLogIt()
    {
        using var phone = PhoneWith(SecretOf(await SignInPhoneAsync(Client)));
        var before = _logs.Lines.Count;
        var phoneBefore = PhoneLines.Count();

        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/app/recordings?q=private-search");
        request.Headers.Add("X-App-Version", "0.0.52");
        (await phone.SendAsync(request)).StatusCode.ShouldBe(HttpStatusCode.OK);

        var line = PhoneLines.Skip(phoneBefore).ShouldHaveSingleItem();
        line.Level.ShouldBe(LogLevel.Information);
        line.Message.ShouldBe("Phone request GET /api/app/recordings from app 0.0.52");
        line.Message.ShouldNotContain("private-search");
        line.Scope["AppVersion"].ShouldBe("0.0.52");

        // The scope stays open for the rest of the request: a line written further down the pipeline carries it too.
        _logs.Lines.Skip(before).Where(other => other.Category != Category && other.Scope.TryGetValue("AppVersion", out var version) && version == "0.0.52")
            .ShouldNotBeEmpty();
    }

    [Test]
    public async Task AppRequest_WhenSignedOut_ShouldStillLogIt()
    {
        var before = PhoneLines.Count();

        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/app/recordings");
        request.Headers.Add("X-App-Version", "0.0.53");
        (await AnonymousClient.SendAsync(request)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);

        PhoneLines.Skip(before).ShouldHaveSingleItem().Scope["AppVersion"].ShouldBe("0.0.53");
    }

    [TestCaseSource(nameof(JunkVersions))]
    public async Task AppRequest_WhenVersionIsJunk_ShouldIgnoreItAndAnswerTheSame(string junk)
    {
        var secret = SecretOf(await SignInPhoneAsync(Client));
        var plain = await GetMeAsync(secret, null);
        var before = PhoneLines.Count();

        var withJunk = await GetMeAsync(secret, junk);

        withJunk.Status.ShouldBe(plain.Status);
        withJunk.Body.ShouldBe(plain.Body);
        PhoneLines.Skip(before).ShouldBeEmpty();
    }

    // HttpClient refuses a raw newline in a header, so the junk goes straight onto the test server's request.
    private async Task<(int Status, string Body)> GetMeAsync(string secret, string? version)
    {
        var context = await Factory.Server.SendAsync(http =>
        {
            http.Request.Method = HttpMethods.Get;
            http.Request.Path = "/api/app/me";
            http.Request.Headers.Authorization = $"Bearer {secret}";
            if (version is not null)
            {
                http.Request.Headers[AppPathMiddleware.VERSION_HEADER] = version;
            }
        });
        using var reader = new StreamReader(context.Response.Body);
        return (context.Response.StatusCode, await reader.ReadToEndAsync());
    }

    [Test]
    public async Task WebRequest_WhenVersionIsSent_ShouldNotLogIt()
    {
        var before = _logs.Lines.Count(line => line.Scope.ContainsKey("AppVersion") || line.Message.Contains("0.0.52"));

        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/me");
        request.Headers.Add("X-App-Version", "0.0.52");
        (await Client.SendAsync(request)).StatusCode.ShouldBe(HttpStatusCode.OK);

        _logs.Lines.Count(line => line.Scope.ContainsKey("AppVersion") || line.Message.Contains("0.0.52")).ShouldBe(before);
    }
}
