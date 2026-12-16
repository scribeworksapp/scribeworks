using ScribeWorks.AppCompat.Api;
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
        text.Split("Breaks app").Length.ShouldBe(2, text);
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

    private void Prepare(string current, string baseline)
    {
        _repository.WriteNew(current);
        _repository.WriteBaseline(baseline);
    }

    private Task<CheckResult> RunAsync()
        => new ApiCheck(new StubReleases(_repository.Releases), _output).RunAsync(new CheckOptions(_repository.Root), CancellationToken.None);
}
