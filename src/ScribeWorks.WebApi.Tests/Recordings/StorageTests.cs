using System.Net;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Recordings;

[TestFixture]
public class StorageTests : RecordingsFixture
{
    [Test]
    public async Task Storage_WhenAdmin_ShouldMatchGolden()
    {
        var response = await Client.GetAsync("/api/storage");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await JsonOf(response), "recordings/storage.json");
    }

    [Test]
    public async Task Storage_WhenRecordingsExist_ShouldSumLiveAudioOnly()
    {
        using var other = ClientFor(await TestUsers.ApprovedAsync("storage-other@example.test"));
        var kept = await CreateAsync(Client, NewRequest("storage-kept"));
        await PutAudioAsync(Client, kept, new byte[1024]);
        var theirs = await CreateAsync(other, NewRequest("storage-theirs"));
        await PutAudioAsync(other, theirs, new byte[2048]);
        var gone = await CreateAsync(Client, NewRequest("storage-gone"));
        await PutAudioAsync(Client, gone, new byte[4096]);
        await Client.DeleteAsync($"/api/recordings/{gone}");

        var body = await JsonOf(await Client.GetAsync("/api/storage"));

        body!["audioLabel"]!.GetValue<string>().ShouldBe("3.0 KB");
        body["recordings"]!.GetValue<int>().ShouldBe(2);
        body["freeLabel"]!.GetValue<string>().ShouldEndWith(" free");
        body["retentionLabel"]!.GetValue<string>().ShouldBe("Audio is kept until its recording is deleted");
    }

    [Test]
    public async Task Storage_WhenNotAdmin_ShouldReturn403()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("storage-person@example.test"));

        (await person.GetAsync("/api/storage")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }
}
