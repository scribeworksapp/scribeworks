using System.Text.Json.Nodes;
using ScribeWorks.AppCompat.Spec;
using ScribeWorks.AppCompat.Tests.Spec.Samples;

namespace ScribeWorks.AppCompat.Tests.Spec;

public class PhoneSpecTests
{
    private string _json = "";
    private JsonNode _document = null!;

    [OneTimeSetUp]
    public async Task GenerateOnce()
    {
        _json = await new PhoneSpec(typeof(SampleController).Assembly).GenerateAsync(CancellationToken.None);
        _document = JsonNode.Parse(_json)!;
    }

    [Test]
    public async Task Spec_WhenWrittenTwice_ShouldBeIdentical()
    {
        var again = await new PhoneSpec(typeof(SampleController).Assembly).GenerateAsync(CancellationToken.None);

        again.ShouldBe(_json);
    }

    [Test]
    public void Spec_WhenActionHasNoGroup_ShouldLeaveItOut()
    {
        var paths = _document["paths"]!.AsObject().Select(p => p.Key).ToList();

        paths.ShouldContain("/api/sample/limited");
        paths.ShouldNotContain("/api/sample/web-only");
        paths.ShouldNotContain("/api/sample/other-group");
    }

    [Test]
    public void Spec_WhenParameterHasLimits_ShouldCarryThem()
    {
        var properties = Schema("LimitedRequest")["properties"]!;

        properties["sourceKind"]!["enum"]!.AsArray().Select(v => (string)v!).ShouldBe(["mic", "file", "plaud"]);
        ((int)properties["sourceName"]!["maxLength"]!).ShouldBe(200);
        ((int)properties["sourceName"]!["minLength"]!).ShouldBe(1);
        ((int)properties["segments"]!["maxItems"]!).ShouldBe(20_000);
    }

    [Test]
    public void Spec_WhenParameterHasPhoneValues_ShouldCarryThem()
    {
        var state = Schema("PhoneValuesReply")["properties"]!["state"]!;

        state["enum"]!.AsArray().Select(v => (string)v!).ShouldBe(["idle", "running", "failed"]);
    }

    [Test]
    public void Spec_WhenPhoneValuesParameterIsNullable_ShouldAllowNull()
    {
        var values = Schema("PhoneValuesReply")["properties"]!["switch"]!["enum"]!.AsArray();

        values.Select(v => (string?)v).ShouldBe(["on", "off", null]);
    }

    [Test]
    public void Spec_WhenNullableParameterHasNoDefault_ShouldNotBeRequired()
    {
        var required = Schema("NullableRequest")["required"]!.AsArray().Select(v => (string)v!).ToList();

        required.ShouldBe(["name"]);
    }

    [Test]
    public void Spec_WhenBodyIsStreamed_ShouldListItsMediaTypes()
    {
        var body = _document["paths"]!["/api/sample/audio"]!["put"]!["requestBody"]!;

        body["content"]!.AsObject().Select(c => c.Key).ShouldBe(["audio/wav", "audio/ogg"]);
        ((bool)body["required"]!).ShouldBeTrue();
    }

    [Test]
    public void Spec_WhenBodyIsJson_ShouldListOnlyApplicationJson()
    {
        var body = _document["paths"]!["/api/sample/limited"]!["post"]!["requestBody"]!;

        body["content"]!.AsObject().Select(c => c.Key).ShouldBe(["application/json"]);
    }

    [Test]
    public void Spec_WhenNullableParameterIsMarkedPhoneRequired_ShouldBeRequired()
    {
        var required = Schema("MarkedRequest")["required"]!.AsArray().Select(v => (string)v!).ToList();

        required.ShouldBe(["name", "sha"]);
    }

    [Test]
    public void Spec_WhenRecordIsOnlyAPropertyOfAnother_ShouldKeepItsPhoneValues()
    {
        var direction = Schema("NestedInner")["properties"]!["direction"]!["enum"]!.AsArray();

        direction.Select(v => (string?)v).ShouldBe(["up", "down"]);
    }

    [Test]
    public async Task Spec_WhenGeneratedFromTheServer_ShouldHaveThe47PhoneOperations()
    {
        var server = JsonNode.Parse(await new PhoneSpec().GenerateAsync(CancellationToken.None))!;

        var operations = server["paths"]!.AsObject().Sum(path => path.Value!.AsObject().Count);

        operations.ShouldBe(47);
        server["servers"].ShouldBeNull();
    }

    [Test]
    public void Spec_WhenReplyIsAFile_ShouldDescribeBinaryBodyUnderItsMediaTypes()
    {
        var replies = _document["paths"]!["/api/sample/audio"]!["get"]!["responses"]!;

        var ok = replies["200"]!["content"]!.AsObject();
        ok.Select(c => c.Key).ShouldBe(["audio/wav", "audio/ogg"]);
        ok.ShouldAllBe(c => (string)c.Value!["schema"]!["format"]! == "binary");
        replies["404"]!["content"]!.AsObject().Select(c => c.Key).ShouldBe(["application/json"]);
        _json.ShouldNotContain("FileResult");
        _json.ShouldNotContain("EntityTagHeaderValue");
        _json.ShouldNotContain("StringSegment");
    }

    private JsonNode Schema(string name) => _document["components"]!["schemas"]![name]!;
}
