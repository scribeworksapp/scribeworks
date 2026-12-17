using Microsoft.Extensions.Time.Testing;
using ScribeWorks.AppCompat.Api;
using ScribeWorks.AppCompat.AppReleases;
using ScribeWorks.AppCompat.Checks;

namespace ScribeWorks.AppCompat.Tests.Api;

public class ApiCheckTests
{
    private StringWriter _output = new();
    private ApiRepository _repository = null!;

    [SetUp]
    public void MakeRepository()
    {
        _output = new StringWriter();
        _repository = new ApiRepository();
    }

    [TearDown]
    public void RemoveRepository()
    {
        _repository.Dispose();
        _output.Dispose();
    }

    [Test]
    public async Task Api_WhenResponseFieldIsRemoved_ShouldFailAndNameEndpointAndBuilds()
    {
        var current = PhoneDocuments.Make(reply: PhoneDocuments.Json("""{"type":"object","required":["id"],"properties":{"id":{"type":"string"}}}"""));
        Prepare(current, current);
        _repository.Release("0.0.52", PhoneDocuments.Make());
        _repository.Release("0.0.53", PhoneDocuments.Make());
        _repository.Release("0.0.58", PhoneDocuments.Make());

        var result = await RunAsync();

        result.ShouldBe(CheckResult.Failed);
        var text = _output.ToString();
        text.ShouldContain("GET /api/recordings/{id}: removed the required property \"words\" from the response with the \"200\" status. Breaks app 0.0.52 to 0.0.58.");
        text.ShouldContain(ApiCheck.ACCEPTED_PATH);
    }

    [Test]
    public async Task Api_WhenRouteIsRemoved_ShouldFail()
    {
        var current = PhoneDocuments.Make(withPostRoute: false);
        Prepare(current, current);
        _repository.Release("0.0.52", PhoneDocuments.Make());

        (await RunAsync()).ShouldBe(CheckResult.Failed);
        _output.ToString().ShouldContain("POST /api/recordings");
    }

    [Test]
    public async Task Api_WhenAllowedValueIsRemoved_ShouldFail()
    {
        var current = PhoneDocuments.Make(request: PhoneDocuments.Json("""{"type":"object","required":["title"],"properties":{"title":{"type":"string","enum":["a"]}}}"""));
        Prepare(current, current);
        _repository.Release("0.0.52", PhoneDocuments.Make(request: PhoneDocuments.Json("""{"type":"object","required":["title"],"properties":{"title":{"type":"string","enum":["a","b"]}}}""")));

        (await RunAsync()).ShouldBe(CheckResult.Failed);
        _output.ToString().ShouldContain("Breaks app 0.0.52");
    }

    [Test]
    public async Task Api_WhenMaxLengthShrinks_ShouldFail()
    {
        var current = PhoneDocuments.Make(request: PhoneDocuments.Json("""{"type":"object","required":["title"],"properties":{"title":{"type":"string","maxLength":100}}}"""));
        Prepare(current, current);
        _repository.Release("0.0.52", PhoneDocuments.Make());

        (await RunAsync()).ShouldBe(CheckResult.Failed);
        _output.ToString().ShouldContain("Breaks app 0.0.52");
    }

    [Test]
    public async Task Api_WhenOptionalRequestFieldOrResponseFieldIsAdded_ShouldPass()
    {
        var current = PhoneDocuments.Make(
            reply: PhoneDocuments.Json("""{"type":"object","required":["id","words"],"properties":{"id":{"type":"string"},"words":{"type":"string"},"extra":{"type":"string"}}}"""),
            request: PhoneDocuments.Json("""{"type":"object","required":["title"],"properties":{"title":{"type":"string","maxLength":200},"note":{"type":"string"}}}"""));
        Prepare(current, PhoneDocuments.Make());
        _repository.Release("0.0.52", PhoneDocuments.Make());

        (await RunAsync()).ShouldBe(CheckResult.Passed);
    }

    [Test]
    public async Task Api_WhenTwoReleasesShareADocument_ShouldCompareOnceAndNameBoth()
    {
        var current = PhoneDocuments.Make(reply: PhoneDocuments.Json("""{"type":"object","required":["id"],"properties":{"id":{"type":"string"}}}"""));
        Prepare(current, current);
        _repository.Release("0.0.52", PhoneDocuments.Make());
        _repository.Release("0.0.53", PhoneDocuments.Make());

        (await RunAsync()).ShouldBe(CheckResult.Failed);
        var text = _output.ToString();
        text.ShouldContain("Breaks app 0.0.52 and 0.0.53.");
        var plainLines = text.Split('\n').Where(line => !line.StartsWith("::error::", StringComparison.Ordinal));
        string.Join('\n', plainLines).Split("Breaks app").Length.ShouldBe(2, text);
    }

    [Test]
    public async Task Api_WhenTwoReleasesShareADocument_ShouldCompareOneDocumentForBoth()
    {
        Prepare(PhoneDocuments.Make(), PhoneDocuments.Make());
        _repository.Release("0.0.52", PhoneDocuments.Make());
        _repository.Release("0.0.53", PhoneDocuments.Make());
        _repository.Release("0.0.54", PhoneDocuments.Make());

        (await RunAsync()).ShouldBe(CheckResult.Passed);
        _output.ToString().ShouldContain("against 2 distinct documents");
    }

    [Test]
    public async Task Api_WhenAReleaseHasDifferentDocuments_ShouldCompareEachOnce()
    {
        Prepare(PhoneDocuments.Make(), PhoneDocuments.Make());
        _repository.Release("0.0.52", PhoneDocuments.Make());
        _repository.Release("0.0.53", PhoneDocuments.WithState("a"));

        (await RunAsync()).ShouldBe(CheckResult.Passed);
        _output.ToString().ShouldContain("against 3 distinct documents");
    }

    [Test]
    public async Task Api_WhenATaggedReleaseHasNoDocument_ShouldNameItNextToTheBaseline()
    {
        var current = PhoneDocuments.Make(reply: PhoneDocuments.Json("{'type':'object','required':['id'],'properties':{'id':{'type':'string'}}}"));
        Prepare(current, PhoneDocuments.Make());
        _repository.Release("0.0.52", null);

        (await RunAsync()).ShouldBe(CheckResult.Failed);
        var text = _output.ToString();
        text.ShouldContain("Breaks app 0.0.52 and the builds before the first tag (14 to 51).");
    }

    [Test]
    public async Task Api_WhenAReplyPropertyUsesAnEnumARequestAlsoUses_ShouldReturn2AndNameTheEntry()
    {
        var state = PhoneDocuments.Json("\"State\":{'type':'string','enum':['a','b']}");
        var document = PhoneDocuments.Make(
            reply: PhoneDocuments.Json("{'type':'object','required':['id'],'properties':{'id':{'type':'string'},'state':{'$ref':'#/components/schemas/State'}}}"),
            request: PhoneDocuments.Json("{'type':'object','required':['title'],'properties':{'title':{'type':'string'},'kind':{'$ref':'#/components/schemas/State'}}}"),
            extraSchemas: state);
        Prepare(document, document);
        _repository.Release("0.0.52", document, PhoneDocuments.OpenValues("Rec.state"));

        (await RunAsync()).ShouldBe(CheckResult.CouldNotRun);
        _output.ToString().ShouldContain("Rec.state");
    }

    [Test]
    public async Task Api_WhenTheCheckoutsOwnOpenEntryIsUnknown_ShouldReturn2AndNameTheEntry()
    {
        Prepare(PhoneDocuments.Make(), PhoneDocuments.Make());
        _repository.WriteOwnOpenValues(PhoneDocuments.OpenValues("Rec.nothing"));

        (await RunAsync()).ShouldBe(CheckResult.CouldNotRun);
        _output.ToString().ShouldContain("Rec.nothing");
    }

    [Test]
    public async Task Api_WhenTheCheckoutsOwnOpenEntryIsUsedByARequest_ShouldReturn2AndNameTheEntry()
    {
        Prepare(PhoneDocuments.Make(), PhoneDocuments.Make());
        _repository.WriteOwnOpenValues(PhoneDocuments.OpenValues("Req.title"));

        (await RunAsync()).ShouldBe(CheckResult.CouldNotRun);
        _output.ToString().ShouldContain("Req.title");
    }

    [Test]
    public async Task Api_WhenAReleaseDocumentIsNotJson_ShouldReturn2()
    {
        Prepare(PhoneDocuments.Make(), PhoneDocuments.Make());
        _repository.Release("0.0.52", "{not json", PhoneDocuments.OpenValues("Rec.id"));

        (await RunAsync()).ShouldBe(CheckResult.CouldNotRun);
        _output.ToString().ShouldContain("could not run");
    }

    [Test]
    [NonParallelizable]
    public async Task Api_WhenRunningInGitHubActions_ShouldWriteErrorLines()
    {
        var current = PhoneDocuments.Make(reply: PhoneDocuments.Json("{'type':'object','required':['id'],'properties':{'id':{'type':'string'}}}"));
        Prepare(current, current);
        _repository.Release("0.0.52", PhoneDocuments.Make());
        var before = Environment.GetEnvironmentVariable("GITHUB_ACTIONS");
        Environment.SetEnvironmentVariable("GITHUB_ACTIONS", "true");
        try
        {
            (await RunAsync()).ShouldBe(CheckResult.Failed);
        }
        finally
        {
            Environment.SetEnvironmentVariable("GITHUB_ACTIONS", before);
        }

        _output.ToString().ShouldContain("::error::GET /api/recordings/{id}: removed the required property");
    }

    [Test]
    public void Api_WhenOasDeltaExitsWithOneAndNoParsedBreaks_ShouldNotPass()
    {
        Should.Throw<ApiCheckCannotRunException>(() => OasDeltaTool.Interpret(1, "[]", "boom"));
        Should.Throw<ApiCheckCannotRunException>(() => OasDeltaTool.Interpret(3, "[]", ""));
        OasDeltaTool.Interpret(0, "[]", "").ShouldBeEmpty();
    }

    [Test]
    public async Task Api_WhenBreakIsAccepted_ShouldPass()
    {
        var current = PhoneDocuments.Make(reply: PhoneDocuments.Json("""{"type":"object","required":["id"],"properties":{"id":{"type":"string"}}}"""));
        Prepare(current, current);
        _repository.Release("0.0.52", PhoneDocuments.Make());
        (await RunAsync()).ShouldBe(CheckResult.Failed);
        var line = _output.ToString().Split('\n').Single(l => l.TrimStart().StartsWith("GET /api/recordings/{id} removed", StringComparison.Ordinal)).Trim();
        _repository.WriteAccepted($"# the app no longer reads words\n{line}\n");
        _output.GetStringBuilder().Clear();

        (await RunAsync()).ShouldBe(CheckResult.Passed);
    }

    [Test]
    public async Task Api_WhenReplyGainsAValueInAClosedSet_ShouldFailAndNameTheBuildsThatDontKnowIt()
    {
        Prepare(PhoneDocuments.WithState("a", "b", "c"), PhoneDocuments.WithState("a", "b", "c"));
        _repository.Release("0.0.52", PhoneDocuments.WithState("a", "b"));
        _repository.Release("0.0.53", PhoneDocuments.WithState("a", "b"));

        (await RunAsync()).ShouldBe(CheckResult.Failed);
        _output.ToString().ShouldContain("Breaks app 0.0.52 and 0.0.53.");
    }

    [Test]
    public async Task Api_WhenReplyGainsAValueInAnOpenSet_ShouldPass()
    {
        Prepare(PhoneDocuments.WithState("a", "b", "c"), PhoneDocuments.WithState("a", "b", "c"));
        _repository.Release("0.0.52", PhoneDocuments.WithState("a", "b"), PhoneDocuments.OpenValues("Rec.state"));

        (await RunAsync()).ShouldBe(CheckResult.Passed);
    }

    [Test]
    public async Task Api_WhenOnlyTheNewerReleaseIsOpen_ShouldNameOnlyTheOlderBuilds()
    {
        Prepare(PhoneDocuments.WithState("a", "b", "c"), PhoneDocuments.WithState("a", "b", "c"));
        _repository.Release("0.0.52", PhoneDocuments.WithState("a", "b"));
        _repository.Release("0.0.58", PhoneDocuments.WithState("a", "b"), PhoneDocuments.OpenValues("Rec.state"));

        (await RunAsync()).ShouldBe(CheckResult.Failed);
        var text = _output.ToString();
        text.ShouldContain("Breaks app 0.0.52.");
        text.ShouldNotContain("0.0.58");
    }

    [TestCase("Rec.nothing")]
    [TestCase("Req.title")]
    public async Task Api_WhenOpenEntryIsUnknownOrUsedByARequest_ShouldReturn2(string entry)
    {
        Prepare(PhoneDocuments.Make(), PhoneDocuments.Make());
        _repository.Release("0.0.52", PhoneDocuments.Make(), PhoneDocuments.OpenValues(entry));

        (await RunAsync()).ShouldBe(CheckResult.CouldNotRun);
        _output.ToString().ShouldContain(entry);
    }

    [Test]
    public async Task Api_WhenToolIsMissing_ShouldReturn2()
    {
        _repository.Dispose();
        _repository = new ApiRepository(withTool: false);
        Prepare(PhoneDocuments.Make(), PhoneDocuments.Make());
        _repository.Release("0.0.52", PhoneDocuments.Make());

        (await RunAsync()).ShouldBe(CheckResult.CouldNotRun);
        _output.ToString().ShouldContain("dotnet tool restore");
    }

    [Test]
    public async Task Api_WhenThereAreNoTags_ShouldCompareWithTheBaselineAndSayNoTagsWereFound()
    {
        Prepare(PhoneDocuments.Make(), PhoneDocuments.Make());

        (await RunAsync()).ShouldBe(CheckResult.Passed);
        _output.ToString().ShouldContain("no app-v tags found");
    }

    [Test]
    public async Task Api_WhenFirstTagIsPastTheWindow_ShouldSkipTheBaselineAndSaySoAndPassWithoutIt()
    {
        _repository.WriteNew(PhoneDocuments.Make());
        _repository.WriteBaseline(PhoneDocuments.WithState("a", "b"));
        _repository.WriteSupport(60);
        _repository.Release("0.0.52", PhoneDocuments.Make(), when: NOW.AddDays(-100));
        _repository.Release("0.0.53", PhoneDocuments.Make(), when: NOW.AddDays(-10));

        (await RunWithTagsAsync()).ShouldBe(CheckResult.Passed);
        var text = _output.ToString();
        text.ShouldContain("out of support");
        text.ShouldContain("src/contracts/app-baseline/ can be deleted");
    }

    [Test]
    public async Task Api_WhenBaselineIsRetiredAndNoReleaseIsSupported_ShouldReturn2()
    {
        _repository.WriteNew(PhoneDocuments.Make());
        _repository.WriteSupport(60);
        _repository.Release("0.0.52", PhoneDocuments.Make(), when: NOW.AddDays(-100));

        (await RunWithTagsAsync()).ShouldBe(CheckResult.CouldNotRun);
        _output.ToString().ShouldContain("git fetch --tags");
    }

    [Test]
    public async Task Api_WhenFirstTagIsWithinTheWindow_ShouldStillRequireTheBaseline()
    {
        _repository.WriteNew(PhoneDocuments.Make());
        _repository.WriteSupport(60);
        _repository.Release("0.0.52", PhoneDocuments.Make(), when: NOW.AddDays(-30));

        (await RunWithTagsAsync()).ShouldBe(CheckResult.CouldNotRun);
        _output.ToString().ShouldContain(ApiCheck.BASELINE_PATH);
    }

    [Test]
    public async Task Api_WhenFirstTagIsPastTheWindowAndAValueIsAddedToAnOpenSetListedByEverySupportedRelease_ShouldPass()
    {
        _repository.WriteNew(PhoneDocuments.WithState("a", "b", "c"));
        _repository.WriteSupport(60);
        _repository.Release("0.0.52", PhoneDocuments.WithState("a", "b"), when: NOW.AddDays(-100));
        _repository.Release("0.0.53", PhoneDocuments.WithState("a", "b"), PhoneDocuments.OpenValues("Rec.state"), NOW.AddDays(-20));
        _repository.Release("0.0.58", PhoneDocuments.WithState("a", "b"), PhoneDocuments.OpenValues("Rec.state"), NOW.AddDays(-5));

        (await RunWithTagsAsync()).ShouldBe(CheckResult.Passed);
    }

    private static readonly DateTimeOffset NOW = new(2026, 12, 14, 12, 0, 0, TimeSpan.Zero);

    private Task<CheckResult> RunWithTagsAsync()
        => new ApiCheck(new GitSupportedReleases(_repository.Root, new FakeTimeProvider(NOW)), _output).RunAsync(new CheckOptions(_repository.Root), CancellationToken.None);

    private void Prepare(string current, string baseline)
    {
        _repository.WriteNew(current);
        _repository.WriteBaseline(baseline);
    }

    private Task<CheckResult> RunAsync()
        => new ApiCheck(new StubReleases(_repository.Releases), _output).RunAsync(new CheckOptions(_repository.Root), CancellationToken.None);
}
