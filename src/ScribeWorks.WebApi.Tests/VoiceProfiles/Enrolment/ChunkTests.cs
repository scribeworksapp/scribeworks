using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.VoiceProfiles;
using ScribeWorks.WebApi.Features.VoiceProfiles.Enrolment;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Enrolment;

[TestFixture]
public class ChunkTests : EnrolmentFixture
{
    [TestCase(0)]
    [TestCase(4)]
    public async Task Chunk_WhenStep0Or4_ShouldBe400InvalidRequest(int step)
    {
        var (client, _) = await PersonAsync($"chunk-step{step}@example.test");
        var consent = await ConsentAsync(client);

        using var response = await PostPartAsync(client, consent, step, 1f);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("invalid_request");
    }

    [Test]
    public async Task Chunk_WhenConsentUnknown_ShouldBe400ConsentUnknown()
    {
        var (client, _) = await PersonAsync("chunk-unknown@example.test");
        await ConsentAsync(client);

        using var response = await PostPartAsync(client, Guid.NewGuid(), 1, 1f);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("consent_unknown");
    }

    [Test]
    public async Task Chunk_WhenAnotherPersonsConsent_ShouldBe400ConsentUnknown()
    {
        var (owner, _) = await PersonAsync("chunk-owner@example.test");
        var (other, _) = await PersonAsync("chunk-other@example.test");
        var consent = await ConsentAsync(owner);

        using var response = await PostPartAsync(other, consent, 1, 1f);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("consent_unknown");
    }

    [Test]
    public async Task Chunk_WhenConsentIsNotTheLatest_ShouldBe400ConsentUnknown()
    {
        var (client, _) = await PersonAsync("chunk-stale@example.test");
        var first = await ConsentAsync(client);
        Clock.Advance(TimeSpan.FromSeconds(1));
        await ConsentAsync(client);

        using var response = await PostPartAsync(client, first, 1, 1f);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("consent_unknown");
    }

    [TestCase("text/plain")]
    [TestCase(null)]
    public async Task Chunk_WhenContentTypeNotAudio_ShouldBe400BadAudio(string? contentType)
    {
        var (client, _) = await PersonAsync($"chunk-type-{contentType?.Length ?? 0}@example.test");
        var consent = await ConsentAsync(client);

        using var response = await PostPartBytesAsync(client, consent, 1, FakeEnrolmentAudio.BytesOf(1f), contentType);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("bad_audio");
    }

    [Test]
    public async Task Chunk_WhenOver5MB_ShouldBe400BadAudio()
    {
        var (client, email) = await PersonAsync("chunk-big@example.test");
        var consent = await ConsentAsync(client);

        using var response = await PostPartBytesAsync(client, consent, 1, new byte[EnrolmentLimits.MAX_PART_BYTES + 1]);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("bad_audio");
        (await Voice.ReadVoiceAsync(email)).Chunks.ShouldBeEmpty();
    }

    [Test]
    public async Task Chunk_WithCodecsParameter_ShouldBeAccepted()
    {
        var (client, _) = await PersonAsync("chunk-codecs@example.test");
        var consent = await ConsentAsync(client);

        using var response = await PostPartAsync(client, consent, 1, 1f, "audio/webm;codecs=opus");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Chunk_WhenAccepted_ShouldStoreOneProtectedPart()
    {
        var (client, email) = await PersonAsync("chunk-store@example.test");
        var consent = await ConsentAsync(client);

        using var response = await PostPartAsync(client, consent, 2, 5f);

        var result = (await response.Content.ReadFromJsonAsync<JsonNode>())!;
        result["accepted"]!.GetValue<bool>().ShouldBeTrue();
        result["totalSpeechMs"]!.GetValue<int>().ShouldBe(9400);
        var part = (await Voice.ReadVoiceAsync(email)).Chunks.Single();
        (part.Step, part.ConsentId, part.SpeechMs).ShouldBe((2, consent, 9400));
        part.Print.ShouldBe(FakeVoiceEmbedder.PrintOf(5f));
    }

    [Test]
    public async Task Chunk_ForTheSameStep_ShouldReplaceThePart()
    {
        var (client, email) = await PersonAsync("chunk-replace@example.test");
        var consent = await ConsentAsync(client);
        (await PostPartAsync(client, consent, 1, 5f)).EnsureSuccessStatusCode();
        var before = (await Voice.ReadVoiceAsync(email)).Chunks.Single();

        using var response = await PostPartAsync(client, consent, 1, 5f);

        response.EnsureSuccessStatusCode();
        var after = (await Voice.ReadVoiceAsync(email)).Chunks.Single();
        after.Id.ShouldNotBe(before.Id);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["totalSpeechMs"]!.GetValue<int>().ShouldBe(9400);
    }

    [Test]
    public async Task Chunk_ForEachAnalyserReason_ShouldGiveItsWords()
    {
        var (client, email) = await PersonAsync("chunk-reasons@example.test");
        var consent = await ConsentAsync(client);
        string[] reasons = [ChunkReasons.TOO_QUIET, ChunkReasons.TOO_LOUD, ChunkReasons.TOO_NOISY, ChunkReasons.CLIPPED, ChunkReasons.ANOTHER_VOICE, ChunkReasons.TOO_SHORT];

        foreach (var reason in reasons)
        {
            Analyser.Enqueue(new ChunkAnalysis(3100, -20, 0, 20, false, reason, null));
            using var response = await PostPartAsync(client, consent, 1, 5f);

            var result = (await response.Content.ReadFromJsonAsync<JsonNode>())!;
            result["accepted"]!.GetValue<bool>().ShouldBeFalse(reason);
            result["reason"]!.GetValue<string>().ShouldBe(reason);
            result["reasonLabel"]!.GetValue<string>().ShouldBe(ChunkReasons.LabelOf(reason));
        }

        (await Voice.ReadVoiceAsync(email)).Chunks.ShouldBeEmpty();
    }

    [Test]
    public async Task Chunk_WhenNotAlike_ShouldBeRejectedNotAlike()
    {
        var (client, email) = await PersonAsync("chunk-notalike@example.test");
        var consent = await ConsentAsync(client);
        (await PostPartAsync(client, consent, 1, 5f)).EnsureSuccessStatusCode();

        using var response = await PostPartAsync(client, consent, 2, 9f);

        var result = (await response.Content.ReadFromJsonAsync<JsonNode>())!;
        result["accepted"]!.GetValue<bool>().ShouldBeFalse();
        result["reason"]!.GetValue<string>().ShouldBe("not_alike");
        result["reasonLabel"]!.GetValue<string>().ShouldBe(ChunkReasons.LabelOf(ChunkReasons.NOT_ALIKE));
        result["totalSpeechMs"]!.GetValue<int>().ShouldBe(9400);
        (await Voice.ReadVoiceAsync(email)).Chunks.Select(c => c.Step).ShouldBe([1]);
    }

    [Test]
    public async Task Chunk_WhenUndecodable_ShouldBe400BadAudio()
    {
        var (client, _) = await PersonAsync("chunk-undecodable@example.test");
        var consent = await ConsentAsync(client);

        using var response = await PostPartBytesAsync(client, consent, 1, [1, 2, 3]);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("bad_audio");
    }

    [Test]
    public async Task Chunk_WhenOver60s_ShouldBe400BadAudio()
    {
        var (client, _) = await PersonAsync("chunk-long@example.test");
        var consent = await ConsentAsync(client);

        using var response = await PostPartBytesAsync(client, consent, 1, new byte[(EnrolmentLimits.MAX_SAMPLES + 1) * sizeof(float)]);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("bad_audio");
    }

    [Test]
    public async Task Chunk_ShouldWriteNothingToTheBlobStore()
    {
        var (client, _) = await PersonAsync("chunk-noblob@example.test");
        var consent = await ConsentAsync(client);

        (await PostPartAsync(client, consent, 1, 5f)).EnsureSuccessStatusCode();

        (!Directory.Exists(BlobPath) || Directory.GetFileSystemEntries(BlobPath).Length == 0).ShouldBeTrue();
    }
}
