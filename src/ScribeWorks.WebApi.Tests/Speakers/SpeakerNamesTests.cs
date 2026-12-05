using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Speakers.Contracts;

namespace ScribeWorks.WebApi.Tests.Speakers;

[TestFixture]
public class SpeakerNamesTests : SpeakersApiFixture
{
    // Each test signs in as its own person, so the names other tests left in this fixture never show up.
    private async Task<HttpClient> NewPersonAsync(string name) => ClientFor(await TestUsers.ApprovedAsync($"{name}@example.test"));

    private async Task<Guid> RecordingWithAsync(HttpClient client, string externalId, params string?[] names)
    {
        var id = await CreateAsync(client, NewRequest(externalId));
        await SeedSpeakersAsync(id, names.Select((name, i) => (i + 1, name, new[] { i })).ToArray());
        return id;
    }

    private static async Task<IReadOnlyList<SpeakerNameRow>> NamesAsync(HttpClient client, string q = "")
    {
        var response = await client.GetAsync($"/api/speaker-names?q={Uri.EscapeDataString(q)}");
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return (await response.Content.ReadFromJsonAsync<SpeakerNamesView>())!.Names;
    }

    [Test]
    public async Task Suggest_ShouldListOnlyMyNamesMostRecordingsFirst()
    {
        using var me = await NewPersonAsync("names-order-me");
        using var other = await NewPersonAsync("names-order-other");
        await RecordingWithAsync(me, "names-mine-1", "Dev Patel", "Lena Fischer", null);
        await RecordingWithAsync(me, "names-mine-2", "Lena Fischer", "Mara Okafor");
        await RecordingWithAsync(me, "names-mine-3", "Lena Fischer", "Mara Okafor");
        await RecordingWithAsync(other, "names-theirs", "Zed Someone", "Lena Fischer");

        var names = await NamesAsync(me);

        names.Select(n => (n.Name, n.UsedLabel)).ToArray().ShouldBe(
            [("Lena Fischer", "3 recordings"), ("Mara Okafor", "2 recordings"), ("Dev Patel", "1 recording")]);
    }

    [Test]
    public async Task Suggest_ShouldMatchAPrefixIgnoringCase()
    {
        using var me = await NewPersonAsync("names-prefix-me");
        await RecordingWithAsync(me, "names-prefix", "Lena Fischer", "Leo Park", "Mara Okafor");

        (await NamesAsync(me, "LE")).Select(n => n.Name).ShouldBe(["Lena Fischer", "Leo Park"]);
        (await NamesAsync(me, "mar")).Select(n => n.Name).ShouldBe(["Mara Okafor"]);
        (await NamesAsync(me, "zz")).ShouldBeEmpty();
    }

    [Test]
    public async Task Suggest_ShouldListAtMost8()
    {
        using var me = await NewPersonAsync("names-many-me");
        await RecordingWithAsync(me, "names-many", Enumerable.Range(1, 12).Select(i => $"Person {i:00}").ToArray());

        (await NamesAsync(me)).Count.ShouldBe(8);
    }

    [Test]
    public async Task Suggest_ShouldLeaveOutMergedAndRemovedSpeakersAndDeletedRecordings()
    {
        using var me = await NewPersonAsync("names-hidden-me");
        var id = await RecordingWithAsync(me, "names-hidden", "Kept Person", "Merged Person", "Removed Person");
        await SetMergedAsync(id, 2, 1);
        await SetRemovedAsync(id, 3);
        var deleted = await RecordingWithAsync(me, "names-deleted", "Deleted Person");
        (await me.DeleteAsync($"/api/recordings/{deleted}")).EnsureSuccessStatusCode();

        (await NamesAsync(me)).Select(n => n.Name).ShouldBe(["Kept Person"]);
    }

    [TestCase(1, "1 recording")]
    [TestCase(6, "6 recordings")]
    public async Task Suggest_UsedLabel_ShouldRead1RecordingOr6Recordings(int recordings, string label)
    {
        using var me = await NewPersonAsync($"names-label-me-{recordings}");
        for (var i = 0; i < recordings; i++)
        {
            await RecordingWithAsync(me, $"names-label-{recordings}-{i}", "Label Person");
        }

        (await NamesAsync(me, "Label")).Single().UsedLabel.ShouldBe(label);
    }

    [Test]
    public async Task Suggest_WhenNoPrefix_ShouldListTheMostUsed()
    {
        using var me = await NewPersonAsync("names-none-me");
        await RecordingWithAsync(me, "names-none-1", "Rare Person", "Common Person");
        await RecordingWithAsync(me, "names-none-2", "Common Person");

        (await NamesAsync(me)).Select(n => n.Name).ShouldBe(["Common Person", "Rare Person"]);
    }
}
