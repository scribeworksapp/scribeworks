using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.VoiceProfiles.Enrolment;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Enrolment;

// Test it: the profile is a one-hot print, so a clip's score is easy to set. The clip's first sample picks its print; the fake
// embedder has no way to give a half-way score, so the bands are checked against TestBands too.
[TestFixture]
public class TestVoiceTests : EnrolmentFixture
{
    [Test]
    public async Task Test_ShouldGiveStrongOkAndWeakBands()
    {
        var (client, email) = await PersonAsync("test-bands@example.test");
        await Voice.SeedProfileAsync(email, FakeVoiceEmbedder.PrintOf(5f), Embedder.ModelSha);

        var strong = await ScoreAsync(client, 5f);
        var weak = await ScoreAsync(client, 6f);

        (strong["strength"]!.GetValue<string>(), strong["label"]!.GetValue<string>()).ShouldBe(("strong", "Strong match"));
        (weak["strength"]!.GetValue<string>(), weak["label"]!.GetValue<string>()).ShouldBe(("weak", "Weak match"));
        TestBands.Of(0.5).Strength.ShouldBe("ok");
        TestBands.Of(0.5).Label.ShouldBe("OK match");
        TestBands.Of(0.45).Strength.ShouldBe("ok");
        TestBands.Of(0.449).Strength.ShouldBe("weak");
        TestBands.Of(0.6).Strength.ShouldBe("strong");
        weak.ContainsKey("score").ShouldBeFalse();
    }

    [Test]
    public async Task Test_WhenNoProfile_ShouldBe409NoProfile()
    {
        var (client, _) = await PersonAsync("test-none@example.test");

        using var response = await PostTestAsync(client, FakeEnrolmentAudio.BytesOf(5f));

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ErrorOf(response)).ShouldBe("no_profile");
    }

    [Test]
    public async Task Test_WhenProfileNeedsRemake_ShouldBe409NoProfile()
    {
        var (client, email) = await PersonAsync("test-remake@example.test");
        await Voice.SeedProfileAsync(email, FakeVoiceEmbedder.PrintOf(5f), new string('a', 64));

        using var response = await PostTestAsync(client, FakeEnrolmentAudio.BytesOf(5f));

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ErrorOf(response)).ShouldBe("no_profile");
    }

    [Test]
    public async Task Test_WhenPrintUnreadable_ShouldBe409NoProfile()
    {
        var (client, email) = await PersonAsync("test-unreadable@example.test");
        await Voice.SeedProfileAsync(email, FakeVoiceEmbedder.PrintOf(5f), Embedder.ModelSha);
        await Voice.MakePrintUnreadableAsync(email);

        using var response = await PostTestAsync(client, FakeEnrolmentAudio.BytesOf(5f));

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ErrorOf(response)).ShouldBe("no_profile");
    }

    [Test]
    public async Task Test_WhenUndecodable_ShouldBe400BadAudio()
    {
        var (client, email) = await PersonAsync("test-undecodable@example.test");
        await Voice.SeedProfileAsync(email, FakeVoiceEmbedder.PrintOf(5f), Embedder.ModelSha);

        using var response = await PostTestAsync(client, [1, 2, 3]);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("bad_audio");
    }

    private static async Task<JsonObject> ScoreAsync(HttpClient client, float first)
    {
        using var response = await PostTestAsync(client, FakeEnrolmentAudio.BytesOf(first));
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JsonObject>())!;
    }
}
