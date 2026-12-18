using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Live;

// Each live event (contract L1) serialised as the LiveEvent base type, with the MVC options (web defaults and string
// enums), is exactly its golden file in src/contracts/live/, and the golden file reads back as that event.
public class LiveEventContractTests
{
    private static readonly Guid RECORDING_ID = Guid.Parse("3f2b9c4e-8a1d-4f6b-9e2a-7c5d1b0a4e83");

    private static readonly JsonSerializerOptions MVC = new(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter() } };

    private static IEnumerable<TestCaseData> Events()
    {
        yield return new TestCaseData(new RecordingChanged(RECORDING_ID), "recordingChanged").SetArgDisplayNames("recordingChanged");
        yield return new TestCaseData(new RecordingDeleted(RECORDING_ID), "recordingDeleted").SetArgDisplayNames("recordingDeleted");
        yield return new TestCaseData(new DevicesChanged(), "devicesChanged").SetArgDisplayNames("devicesChanged");
        yield return new TestCaseData(new AccountChanged(), "accountChanged").SetArgDisplayNames("accountChanged");
        yield return new TestCaseData(new PeopleChanged(), "peopleChanged").SetArgDisplayNames("peopleChanged");
        yield return new TestCaseData(new TranscriptionChanged(), "transcriptionChanged").SetArgDisplayNames("transcriptionChanged");
    }

    [TestCaseSource(nameof(Events))]
    public void LiveEvent_WhenSerialised_ShouldMatchGolden(LiveEvent e, string type)
    {
        var golden = Golden.Load($"live/{type}.json");

        var actual = JsonSerializer.SerializeToNode<LiveEvent>(e, MVC);

        JsonNode.DeepEquals(actual, golden).ShouldBeTrue($"{actual?.ToJsonString()} is not {golden.ToJsonString()}");
        golden.Deserialize<LiveEvent>(MVC).ShouldBe(e);
    }
}
