using System.Net;

namespace ScribeWorks.WebApi.Tests.Recordings;

[TestFixture]
public class OwnerParamTests : RecordingsFixture
{
    [Test]
    public async Task Recordings_WhenOwnerIsBogus_ShouldReturn400BadOwner()
    {
        var response = await Client.GetAsync("/api/recordings?owner=everyone");

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("bad_owner");
    }

    [Test]
    public async Task Recordings_WhenOwnerMine_ShouldListAsBefore()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("owner-mine@example.test"));
        var id = await CreateAsync(person, NewRequest("owner-mine"));

        var withParam = await JsonOf(await person.GetAsync("/api/recordings?owner=mine"));
        var without = await JsonOf(await person.GetAsync("/api/recordings"));

        withParam!["rows"]!.AsArray().Single()!["id"]!.GetValue<Guid>().ShouldBe(id);
        withParam["owner"]!.GetValue<string>().ShouldBe("mine");
        without!["owner"]!.GetValue<string>().ShouldBe("mine");
        var row = withParam["rows"]!.AsArray().Single()!;
        row["access"]!.GetValue<string>().ShouldBe("owner");
        row["ownerName"]!.GetValue<string>().ShouldBe("owner-mine");
        row["sharingLabel"]!.GetValue<string>().ShouldBe("Private");
        withParam["counts"]!["mine"]!.GetValue<int>().ShouldBe(1);
    }

    [TestCase("others")]
    [TestCase("all")]
    public async Task Recordings_WhenOwnerIsOthersOrAll_ShouldBeAccepted(string owner)
    {
        var response = await Client.GetAsync($"/api/recordings?owner={owner}");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await JsonOf(response))!["owner"]!.GetValue<string>().ShouldBe(owner);
    }
}
