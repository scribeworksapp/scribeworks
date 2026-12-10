using System.Text.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Speakers.Phone;

[TestFixture]
public class PhoneSpeakersGoldenTests
{
    [Test]
    public void CreateRequestGolden_WhenRoundTripped_ShouldEqualTheGolden()
    {
        var actual = RoundTrip<CreateRecordingRequest>(PhoneSpeakersFixture.CreateGolden);

        JsonNode.DeepEquals(actual, Golden.Load(PhoneSpeakersFixture.CreateGolden)).ShouldBeTrue();
    }

    [Test]
    public void PhoneSpeakersGolden_WhenRoundTripped_ShouldEqualTheGolden()
    {
        var actual = RoundTrip<PhoneSpeakersRequest>(PhoneSpeakersFixture.PutGolden);

        JsonNode.DeepEquals(actual, Golden.Load(PhoneSpeakersFixture.PutGolden)).ShouldBeTrue();
    }

    [Test]
    public void CreateRequestGolden_WhenRead_ShouldHaveFourSpeakersAndSegmentThreeOffItsBiggestOverlap()
    {
        var request = Golden.Load(PhoneSpeakersFixture.CreateGolden).Deserialize<CreateRecordingRequest>(JsonSerializerOptions.Web)!;

        request.PhoneName.ShouldBe("Pixel 9");
        request.Speakers!.Count.ShouldBe(4);
        request.Speakers.Turns.Select(t => t.Speaker).Distinct().Order().ShouldBe([1, 2, 3, 4]);
        request.Speakers.Owner!.Number.ShouldBe(2);
        request.Speakers.Names.Select(n => n.Number).ShouldNotContain(request.Speakers.Owner.Number);
        var segment = request.Segments[3];
        var biggest = request.Speakers.Turns
            .OrderByDescending(t => Math.Min(t.EndMs, segment.EndMs) - Math.Max(t.StartMs, segment.StartMs))
            .First();
        segment.Speaker.ShouldNotBeNull();
        segment.Speaker.ShouldNotBe(biggest.Speaker);
    }

    [Test]
    public void PhoneSpeakersGolden_WhenRead_ShouldHaveThreeSpeakersAndNamesForOneAndTwo()
    {
        var request = Golden.Load(PhoneSpeakersFixture.PutGolden).Deserialize<PhoneSpeakersRequest>(JsonSerializerOptions.Web)!;

        request.PhoneName.ShouldBe("Pixel 9");
        request.Speakers!.Count.ShouldBe(3);
        request.Speakers.Names.Select(n => n.Number).ShouldBe([1, 2]);
        request.Speakers.Owner!.Number.ShouldBe(3);
        request.Segments!.Count.ShouldBe(6);
    }

    [Test]
    public void ExistingCreateGolden_WhenRoundTripped_ShouldStillMatchWithoutSpeakers()
    {
        var actual = RoundTrip<CreateRecordingRequest>("recordings/create-request.json");

        actual!.AsObject().ContainsKey("speakers").ShouldBeFalse();
    }

    private static JsonNode? RoundTrip<T>(string golden)
        where T : class
    {
        var record = Golden.Load(golden).Deserialize<T>(JsonSerializerOptions.Web);
        record.ShouldNotBeNull();
        var actual = JsonSerializer.SerializeToNode(record, JsonSerializerOptions.Web);
        ContractShape.AssertMatches(actual, golden);
        return actual;
    }
}
