using System.Net;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Speakers.Contracts;

[TestFixture]
public class RecordingPageSpeakersTests : SpeakerJobsFixture
{
    [Test]
    public async Task Get_WhenNoAudio_ShouldSayNeedsAudioAndNameThePhone()
    {
        var id = await CreateAsync(Client, NewRequest("speakers-no-audio", phoneName: "Pixel 8"));

        var response = await Client.GetAsync($"/api/recordings/{id}");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var speakers = (await JsonOf(response))!["speakers"]!;
        speakers["state"]!.GetValue<string>().ShouldBe("needs_audio");
        speakers["statusLabel"]!.GetValue<string>().ShouldContain("Pixel 8");
        speakers["rows"]!.AsArray().ShouldBeEmpty();
        speakers["timeline"]!.AsArray().ShouldBeEmpty();
        ContractShape.AssertMatches(await JsonOf(await Client.GetAsync($"/api/recordings/{id}")), "speakers/recording-page-needs-audio.json");
    }

    [Test]
    public async Task Get_WhenNoAudioAndNoPhoneName_ShouldNameThePhoneInGeneral()
    {
        var id = await CreateAsync(Client, NewRequest("speakers-no-phone", sourceKind: "mic", phoneName: null));

        var speakers = (await JsonOf(await Client.GetAsync($"/api/recordings/{id}")))!["speakers"]!;

        speakers["state"]!.GetValue<string>().ShouldBe("needs_audio");
        speakers["statusLabel"]!.GetValue<string>().ShouldContain("the phone");
    }

    [Test]
    public async Task Get_ShouldGiveEachSegmentItsIndexAndEndMs()
    {
        var request = NewRequest("speakers-order") with
        {
            Segments = [new(5000, 6000, "second"), new(0, 1000, "first"), new(5000, 7000, "third")],
        };
        var id = await CreateAsync(Client, request);

        var segments = (await JsonOf(await Client.GetAsync($"/api/recordings/{id}")))!["segments"]!.AsArray();

        segments.Select(s => s!["text"]!.GetValue<string>()).ShouldBe(["first", "second", "third"]);
        segments.Select(s => s!["index"]!.GetValue<int>()).ShouldBe([1, 0, 2]);
        segments.Select(s => s!["endMs"]!.GetValue<int>()).ShouldBe([1000, 6000, 7000]);
        segments[0]!["speakerId"].ShouldBeNull();
    }

    [Test]
    public async Task Get_WhenAudioIsThereAndTheStoredStateIsNone_ShouldSayNone()
    {
        var id = await CreateAsync(Client, NewRequest("speakers-none"));
        await PutAudioAsync(Client, id, new byte[2048]);
        await WaitUntilIdleAsync(id);
        await SetStateAsync(id, SpeakersState.None);

        var body = await JsonOf(await Client.GetAsync($"/api/recordings/{id}"));

        body!["speakers"]!["state"]!.GetValue<string>().ShouldBe("none");
        body["durationMs"]!.GetValue<long>().ShouldBe(3_723_000);
    }
}
