using System.Text.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Agents.Tools;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Agents.Mcp;

// Each tool's result record, built from its golden and serialised the way McpToolErrors does, comes out as the golden. The
// tools are not called, so these stay green when the real bodies replace the fake ones.
public class McpResultShapeTests
{
    [Test]
    public void ListRecordingsResult_ShouldSerialiseToGoldenShape()
    {
        var actual = Serialised<ListRecordingsResult>("mcp/list-recordings.json");

        actual.ToJsonString().ShouldBe(Golden.Load("mcp/list-recordings.json").ToJsonString(), "a round trip changes no value");
    }

    [Test]
    public void ListRecordingsEmptyResult_ShouldSerialiseToGoldenShape()
    {
        var actual = Serialised<ListRecordingsResult>("mcp/list-recordings-empty.json");

        actual.ToJsonString().ShouldBe(Golden.Load("mcp/list-recordings-empty.json").ToJsonString(), "a round trip changes no value");
    }

    [Test]
    public void SearchRecordingsResult_ShouldSerialiseToGoldenShape()
    {
        var actual = Serialised<SearchRecordingsResult>("mcp/search-recordings.json");

        actual.ToJsonString().ShouldBe(Golden.Load("mcp/search-recordings.json").ToJsonString(), "a round trip changes no value");
    }

    [Test]
    public void GetRecordingResult_ShouldSerialiseToGoldenShape()
    {
        var actual = Serialised<GetRecordingResult>("mcp/get-recording.json");

        actual.ToJsonString().ShouldBe(Golden.Load("mcp/get-recording.json").ToJsonString(), "a round trip changes no value");
    }

    [Test]
    public void GetAudioLinkResult_ShouldSerialiseToGoldenShape()
    {
        var actual = Serialised<GetAudioLinkResult>("mcp/get-audio-link.json");

        actual.ToJsonString().ShouldBe(Golden.Load("mcp/get-audio-link.json").ToJsonString(), "a round trip changes no value");
    }

    [Test]
    public void GetTranscriptResult_ShouldSerialiseToGoldenShape()
    {
        var actual = Serialised<GetTranscriptResult>("mcp/get-transcript.json");

        actual.ToJsonString().ShouldBe(Golden.Load("mcp/get-transcript.json").ToJsonString(), "a round trip changes no value");
    }

    [Test]
    public void GetTranscriptCleanResult_ShouldSerialiseToGoldenShape()
    {
        var actual = Serialised<GetTranscriptResult>("mcp/get-transcript-clean.json");

        actual.ToJsonString().ShouldBe(Golden.Load("mcp/get-transcript-clean.json").ToJsonString(), "a round trip changes no value");
    }

    [Test]
    public void RenameRecordingResult_ShouldSerialiseToGoldenShape()
    {
        var actual = Serialised<RenameRecordingResult>("mcp/rename-recording.json");

        actual.ToJsonString().ShouldBe(Golden.Load("mcp/rename-recording.json").ToJsonString(), "a round trip changes no value");
    }

    [Test]
    public void RenameSpeakerResult_ShouldSerialiseToGoldenShape()
    {
        var actual = Serialised<RenameSpeakerResult>("mcp/rename-speaker.json");

        actual.ToJsonString().ShouldBe(Golden.Load("mcp/rename-speaker.json").ToJsonString(), "a round trip changes no value");
    }

    [Test]
    public void ListVocabularyResult_ShouldSerialiseToGoldenShape()
    {
        var actual = Serialised<ListVocabularyResult>("mcp/list-vocabulary.json");

        actual.ToJsonString().ShouldBe(Golden.Load("mcp/list-vocabulary.json").ToJsonString(), "a round trip changes no value");
    }

    [Test]
    public void AddVocabularyWordResult_ShouldSerialiseToGoldenShape()
    {
        var actual = Serialised<AddVocabularyWordResult>("mcp/add-vocabulary-word.json");

        actual.ToJsonString().ShouldBe(Golden.Load("mcp/add-vocabulary-word.json").ToJsonString(), "a round trip changes no value");
    }

    [Test]
    public void UpdateVocabularyWordResult_ShouldSerialiseToGoldenShape()
    {
        var actual = Serialised<UpdateVocabularyWordResult>("mcp/update-vocabulary-word.json");

        actual.ToJsonString().ShouldBe(Golden.Load("mcp/update-vocabulary-word.json").ToJsonString(), "a round trip changes no value");
    }

    private static JsonNode Serialised<TResult>(string goldenPath)
        where TResult : class
    {
        var record = Golden.Load(goldenPath).Deserialize<TResult>(JsonSerializerOptions.Web);
        record.ShouldNotBeNull();
        var actual = JsonSerializer.SerializeToNode(record, JsonSerializerOptions.Web)!;
        ContractShape.AssertMatches(actual, goldenPath);
        return actual;
    }
}
