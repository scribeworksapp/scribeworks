using System.Text.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Recordings.Contracts;

namespace ScribeWorks.WebApi.Tests.Contracts;

public class RecordingContractTests
{
    [Test]
    public void CreateRequest_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<CreateRecordingRequest>("recordings/create-request.json").ShouldNotBeNull();
    }

    [Test]
    public void CreateResponse_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<CreateRecordingResponse>("recordings/create-response.json").ShouldNotBeNull();
    }

    [Test]
    public void RecordingsPage_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<RecordingsPageView>("recordings/recordings-page.json").ShouldNotBeNull();
    }

    [Test]
    public void RecordingsPageEmpty_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<RecordingsPageView>("recordings/recordings-page-empty.json").ShouldNotBeNull();
    }

    [Test]
    public void RecordingPage_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<RecordingPageView>("recordings/recording-page.json").ShouldNotBeNull();
    }

    [Test]
    public void Rename_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<RenameRecordingRequest>("recordings/rename-request.json").ShouldNotBeNull();
    }

    [Test]
    public void Storage_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<StorageView>("recordings/storage.json").ShouldNotBeNull();
    }

    /// <summary>Deserialises the golden file into its record, serialises it back and asserts the shape; returns the result.</summary>
    private static JsonNode? RoundTrip<T>(string goldenPath)
        where T : class
    {
        var record = Golden.Load(goldenPath).Deserialize<T>(JsonSerializerOptions.Web);
        record.ShouldNotBeNull();
        var actual = JsonSerializer.SerializeToNode(record, JsonSerializerOptions.Web);
        ContractShape.AssertMatches(actual, goldenPath);
        return actual;
    }
}
