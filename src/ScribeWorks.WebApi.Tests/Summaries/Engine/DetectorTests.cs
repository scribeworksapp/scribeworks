using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Tests.Summaries.Engine;

[TestFixture]
public class DetectorTests
{
    private static readonly DetectCandidate Meeting = new(Guid.NewGuid(), "Meeting", "Several people discussing work");
    private static readonly DetectCandidate Interview = new(Guid.NewGuid(), "Interview", "One side asks, the other answers");
    private static readonly DetectCandidate General = new(Guid.NewGuid(), "1:1", "A manager and a report");
    private static readonly DetectCandidate[] Candidates = [Meeting, Interview, General];

    private static Task<DetectResult> Run(ScriptedLlmClient client, int minutes = 20)
        => new Detector(client).DetectAsync(EngineFixtures.Transcript(minutes), Candidates, EngineFixtures.Route(8192), EngineFixtures.Run(), CancellationToken.None);

    [Test]
    public async Task Detect_WhenModelWrapsJsonInFence_ShouldParse()
    {
        var client = new ScriptedLlmClient((_, _) =>
            "Sure! Here you go:\n```json\n{\"candidates\":[{\"name\":\"Meeting\",\"score\":90},{\"name\":\"Interview\",\"score\":6},{\"name\":\"1:1\",\"score\":4}]}\n```\nHope that helps.");

        var result = await Run(client);

        result.TemplateId.ShouldBe(Meeting.TemplateId);
        result.Confidence.ShouldBe(90);
        result.RunnerUpTemplateId.ShouldBe(Interview.TemplateId);
        result.RunnerUpConfidence.ShouldBe(6);
        result.NotSure.ShouldBeFalse();
        result.SampleFromMs.ShouldBe(0);
        result.SampleToMs.ShouldBe(3 * 60_000);
        client.Calls.Count.ShouldBe(1);
    }

    [Test]
    public async Task Detect_WhenScoresDontSum_ShouldNormalise()
    {
        var client = new ScriptedLlmClient((_, _) =>
            "{\"candidates\":[{\"name\":\"Meeting\",\"score\":30},{\"name\":\"Interview\",\"score\":60},{\"name\":\"1:1\",\"score\":10}]}");

        var result = await Run(client);

        result.TemplateId.ShouldBe(Interview.TemplateId);
        result.Confidence.ShouldBe(60);
        result.RunnerUpTemplateId.ShouldBe(Meeting.TemplateId);
        result.RunnerUpConfidence.ShouldBe(30);
    }

    [Test]
    public async Task Detect_WhenScoresDontSumToWholeNumbers_ShouldStillTotal100()
    {
        var client = new ScriptedLlmClient((_, _) =>
            "{\"candidates\":[{\"name\":\"Meeting\",\"score\":1},{\"name\":\"Interview\",\"score\":1},{\"name\":\"1:1\",\"score\":1}]}");

        var result = await Run(client);

        (result.Confidence + result.RunnerUpConfidence!.Value).ShouldBe(67);
        result.Confidence.ShouldBe(34);
    }

    [Test]
    public async Task Detect_WhenUnknownName_ShouldIgnore()
    {
        var client = new ScriptedLlmClient((_, _) =>
            "{\"candidates\":[{\"name\":\"Podcast\",\"score\":99},{\"name\":\"meeting\",\"score\":15},{\"name\":\"Interview\",\"score\":5}]}");

        var result = await Run(client);

        result.TemplateId.ShouldBe(Meeting.TemplateId);
        result.Confidence.ShouldBe(75);
        result.RunnerUpTemplateId.ShouldBe(Interview.TemplateId);
        result.RunnerUpConfidence.ShouldBe(25);
    }

    [Test]
    public async Task Detect_WhenGarbageThenJson_ShouldRetryOnce()
    {
        var client = new ScriptedLlmClient((_, call) => call == 1
            ? "I think it is a meeting."
            : "{\"candidates\":[{\"name\":\"Meeting\",\"score\":80}]}");

        var result = await Run(client);

        result.Confidence.ShouldBe(100);
        result.RunnerUpTemplateId.ShouldBeNull();
        client.Calls.Count.ShouldBe(2);
    }

    [Test]
    public async Task Detect_WhenGarbageTwice_ShouldFailBadResponse()
    {
        var client = new ScriptedLlmClient((_, _) => "no idea, sorry");

        var failure = await Should.ThrowAsync<LlmFailureException>(() => Run(client));

        failure.Failure.Kind.ShouldBe(LlmFailureKind.BadResponse);
        client.Calls.Count.ShouldBe(2);
    }

    [Test]
    public async Task Detect_WhenOnlyUnknownNames_ShouldFailBadResponse()
    {
        var client = new ScriptedLlmClient((_, _) => "{\"candidates\":[{\"name\":\"Podcast\",\"score\":99}]}");

        var failure = await Should.ThrowAsync<LlmFailureException>(() => Run(client));

        failure.Failure.Kind.ShouldBe(LlmFailureKind.BadResponse);
    }

    [Test]
    public async Task Detect_ShouldSendCandidatesAndOnlyTheSample()
    {
        var client = new ScriptedLlmClient((_, _) => "{\"candidates\":[{\"name\":\"Meeting\",\"score\":80}]}");

        await Run(client, 20);

        var text = string.Join("\n", client.Calls[0].Select(m => m.Content));
        text.ShouldContain("- Meeting: Several people discussing work");
        text.ShouldContain("Weekly sync");
        text.ShouldContain("(first 3 min)");
        text.ShouldContain("[02:00]");
        text.ShouldNotContain("[03:00]");
    }
}
