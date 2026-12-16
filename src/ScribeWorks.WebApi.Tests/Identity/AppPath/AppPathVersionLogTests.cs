using System.Net;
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
        services.AddSingleton<ILoggerFactory>(new LoggerFactory([_logs]));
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
        var before = PhoneLines.Count();

        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/app/recordings?q=private-search");
        request.Headers.Add("X-App-Version", "0.0.52");
        (await phone.SendAsync(request)).StatusCode.ShouldBe(HttpStatusCode.OK);

        var line = PhoneLines.Skip(before).ShouldHaveSingleItem();
        line.Level.ShouldBe(LogLevel.Information);
        line.Message.ShouldBe("Phone request GET /api/app/recordings from app 0.0.52");
        line.Message.ShouldNotContain("private-search");
        line.Scope["AppVersion"].ShouldBe("0.0.52");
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
        using var phone = PhoneWith(SecretOf(await SignInPhoneAsync(Client)));
        var plain = await phone.GetAsync("/api/app/me");
        var before = PhoneLines.Count();

        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/app/me");
        request.Headers.TryAddWithoutValidation("X-App-Version", junk.Replace("\n", " "));
        var withJunk = await phone.SendAsync(request);

        withJunk.StatusCode.ShouldBe(plain.StatusCode);
        (await withJunk.Content.ReadAsStringAsync()).ShouldBe(await plain.Content.ReadAsStringAsync());
        PhoneLines.Skip(before).ShouldBeEmpty();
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
