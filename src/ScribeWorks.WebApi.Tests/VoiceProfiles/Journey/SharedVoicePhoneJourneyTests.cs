using System.Collections.Concurrent;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Tests.Auth;
using static ScribeWorks.WebApi.Tests.VoiceProfiles.Journey.JourneySteps;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Journey;

// Shared voice matching for a phone's recording: the phone sends the recording and its speakers first, and the names arrive when the
// audio does. Fakes: the voice reader (the voices of each speaker), the voice embedder, the enrolment audio and analyser.
[TestFixture]
[CancelAfter(120000)]
public class SharedVoicePhoneJourneyTests : VoicePhoneJourneyFixture
{
    private readonly ConcurrentQueue<Reply> _replies = new();
    private World? _world;

    [SetUp]
    public async Task StartWithSharedOff()
    {
        await Voice.SetSharedAsync(on: false);
        _replies.Clear();
    }

    [TearDown]
    public async Task EveryoneDeletesTheirProfile()
    {
        if (_world is { } world)
        {
            foreach (var person in new[] { world.Lena, world.Ben, world.Dana })
            {
                using var gone = await person.Client.DeleteAsync(PAGE);
            }

            _world = null;
        }
    }

    [Test]
    public async Task PhoneUpload_WhenTheAudioArrivesAfterTheSpeakers_ShouldNameLenaAndBenThenAndNotDanaOrTheCustomer()
    {
        const string TAG = "phone";
        var mara = await MemberAsync(ADMIN_EMAIL);
        _world = await SharedWorld.BuildAsync(MemberAsync, mara, () => Clock.Advance(TimeSpan.FromMinutes(1)), TAG);
        var world = _world;
        var id = await PostCreateAsync(world.Sam.Client, NoNamesCreateBody("phone-shared-journey"));

        // The phone's speakers are there, with nobody named: its own hint is empty and the audio isn't up yet.
        (await RowsOfAsync(world.Sam.Client, id)).ShouldAllBe(r => r.Name == null && r.Match == null);

        VoiceReader.Script(id.ToString("N"), (1, OtherVoice(World.SAM)), (2, OwnerVoice(World.LENA)), (3, OwnerVoice(World.BEN)), (4, OwnerVoice(World.DANA)));
        (await PutAudioAsync(world.Sam.Client, id, new byte[2048])).EnsureSuccessStatusCode();

        var named = await PollForAsync(
            () => RowsOfAsync(world.Sam.Client, id),
            rows => rows.Count(r => r.Name != null) == 2,
            "the names never arrived after the audio");
        named.ShouldBe([(1, null, null), (2, world.Lena.Name, "matched"), (3, world.Ben.Name, "matched"), (4, null, null)]);
        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldBe(world.Lena.Id);
        (await Voice.ReadVoiceUserIdAsync(id, 3)).ShouldBe(world.Ben.Id);
        ShouldHaveRaisedNoSpeakersNamed(id);
        foreach (var outsider in new[] { world.Ben, world.Dana, world.Stranger })
        {
            (await outsider.Client.GetAsync($"/api/recordings/{id}")).StatusCode.ShouldBe(System.Net.HttpStatusCode.NotFound);
        }

        var seen = string.Join('\n', _replies.Where(r => r.By != world.Dana.Email).Select(r => r.Body));
        seen.ShouldNotContain(world.Dana.Name);
        seen.ShouldNotContain(world.Dana.Email);
        seen.ShouldNotContain("score", Case.Insensitive);
        seen.ShouldNotContain("modelSha", Case.Insensitive);
    }

    // The create golden with its speakers all unnamed by the phone and no hint of an owner, since Sam has no profile.
    private static JsonNode NoNamesCreateBody(string externalId)
    {
        var body = CreateBody(externalId);
        body["speakers"]!["names"] = new JsonArray();
        body["speakers"]!["owner"] = null;
        return body;
    }

    private static async Task<IReadOnlyList<(int Number, string? Name, string? Match)>> RowsOfAsync(HttpClient person, Guid recording)
    {
        var speakers = await SpeakersOfAsync(person, recording);
        return [.. speakers["rows"]!.AsArray().Select(r => (r!["number"]!.GetValue<int>(), r["name"]?.GetValue<string>(), r["match"]?.GetValue<string>())).OrderBy(r => r.Item1)];
    }

    private async Task<Member> MemberAsync(string email)
    {
        if (!string.Equals(email, ADMIN_EMAIL, StringComparison.OrdinalIgnoreCase))
        {
            await TestUsers.ApprovedAsync(email);
        }

        var client = Factory.CreateDefaultClient(new ReplyTape(email, _replies));
        client.DefaultRequestHeaders.Add(TestAuthHandler.HEADER, email);
        var me = (await client.GetFromJsonAsync<JsonNode>("/api/me"))!;
        return new Member(email, client, await Voice.ReadUserIdAsync(email), me["name"]!.GetValue<string>());
    }
}
