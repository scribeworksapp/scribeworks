using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Tags;

namespace ScribeWorks.WebApi.Tests.Tags;

// C4: the reader every other task uses.
[TestFixture]
public class RecordingTagsReaderTests : TagsFixture
{
    private async Task<T> WithReaderAsync<T>(Func<IRecordingTags, Task<T>> ask)
    {
        using var scope = Factory.Services.CreateScope();
        return await ask(scope.ServiceProvider.GetRequiredService<IRecordingTags>());
    }

    [Test]
    public async Task ForAsync_WhenARecordingHasNone_ShouldStillBeInTheResultWithAnEmptyList()
    {
        using var person = await NewPersonAsync();
        var bare = await UploadAsync(person);
        var tagged = await UploadAsync(person);
        await TagKit.PutOnAsync(person, tagged, await TagKit.AddAsync(person, "Hiring"));

        var result = await WithReaderAsync(r => r.ForAsync([bare, tagged]));

        result.Keys.ShouldBe([bare, tagged], ignoreOrder: true);
        result[bare].ShouldBeEmpty();
        result[tagged].Select(t => t.Name).ShouldBe(["Hiring"]);
    }

    [Test]
    public async Task ForAsync_WhenAskedForNothing_ShouldBeEmpty()
    {
        (await WithReaderAsync(r => r.ForAsync([]))).ShouldBeEmpty();
    }

    [Test]
    public async Task ForAsync_ShouldSortByNameIgnoringCaseAndGiveTheColour()
    {
        using var person = await NewPersonAsync();
        var recording = await UploadAsync(person);
        foreach (var name in new[] { "zeta", "Alpha", "beta" })
        {
            await TagKit.PutOnAsync(person, recording, await TagKit.AddAsync(person, name, colour: "#1d76db"));
        }

        var tags = (await WithReaderAsync(r => r.ForAsync([recording])))[recording];

        tags.Select(t => t.Name).ShouldBe(["Alpha", "beta", "zeta"]);
        tags.ShouldAllBe(t => t.Colour == "#1d76db");
    }

    [Test]
    public async Task ForAsync_ShouldSortByTheKeyInOrdinalOrder()
    {
        using var person = await NewPersonAsync();
        var recording = await UploadAsync(person);
        foreach (var name in new[] { "AB", "a-b", "A B" })
        {
            await TagKit.PutOnAsync(person, recording, await TagKit.AddAsync(person, name, "Described."));
        }
        var userId = await IdOfAsync(person);

        (await TagsOnAsync(recording)).Select(t => t.Name).ShouldBe(["A B", "a-b", "AB"]);
        (await WithReaderAsync(r => r.OfferedAsync(userId))).Select(o => o.Name).ShouldBe(["A B", "a-b", "AB"]);
    }

    [Test]
    public async Task ForAsync_ShouldLeaveOutRemovedAndDeletedTags()
    {
        using var person = await NewPersonAsync();
        var recording = await UploadAsync(person);
        var kept = await TagKit.AddAsync(person, "Kept");
        var removed = await TagKit.AddAsync(person, "Removed");
        var deleted = await TagKit.AddAsync(person, "Deleted");
        foreach (var tag in new[] { kept, removed, deleted })
        {
            await TagKit.PutOnAsync(person, recording, tag);
        }
        await person.DeleteAsync($"/api/recordings/{recording}/tags/{removed}");
        await person.DeleteAsync($"/api/tags/{deleted}");

        (await TagsOnAsync(recording)).Select(t => t.Id).ShouldBe([kept]);
    }

    [Test]
    public async Task OfferedAsync_ShouldLeaveOutTagsWithNoDescriptionAndDeletedOnesAndOtherPeoples()
    {
        using var person = await NewPersonAsync();
        using var other = await NewPersonAsync();
        await TagKit.AddAsync(person, "Hiring", "Interviews and candidates.");
        await TagKit.AddAsync(person, "Learning");
        await TagKit.AddAsync(other, "Theirs", "Not yours.");
        var gone = await TagKit.AddAsync(person, "Aardvark", "Gone soon.");
        await person.DeleteAsync($"/api/tags/{gone}");
        await TagKit.AddAsync(person, "budget", "Money.");
        var userId = await IdOfAsync(person);

        var offered = await WithReaderAsync(r => r.OfferedAsync(userId));

        offered.Select(o => (o.Name, o.Description)).ShouldBe([("budget", "Money."), ("Hiring", "Interviews and candidates.")]);
    }

}
