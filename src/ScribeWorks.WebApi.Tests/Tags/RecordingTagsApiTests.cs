using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Tags;
using ScribeWorks.WebApi.Features.Tags.Contracts;
using ScribeWorks.WebApi.Features.Tags.Data;

namespace ScribeWorks.WebApi.Tests.Tags;

// C2: putting a tag on a recording and taking it off, by hand.
[TestFixture]
public class RecordingTagsApiTests : TagsFixture
{
    private static string Route(Guid recording, Guid tag) => $"/api/recordings/{recording}/tags/{tag}";

    [Test]
    public async Task PutThenDelete_ShouldBeIdempotent()
    {
        using var person = await NewPersonAsync();
        var tag = await TagKit.AddAsync(person, "Hiring");
        var recording = await UploadAsync(person);

        (await person.DeleteAsync(Route(recording, tag))).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await person.PutAsync(Route(recording, tag), null)).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await person.PutAsync(Route(recording, tag), null)).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await TagsOnAsync(recording)).Select(t => t.Id).ShouldBe([tag]);
        (await person.DeleteAsync(Route(recording, tag))).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await person.DeleteAsync(Route(recording, tag))).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await TagsOnAsync(recording)).ShouldBeEmpty();
    }

    [Test]
    public async Task Put_WhenTwoRequestsPutTheTagOnAtOnce_ShouldAnswer204ToBoth()
    {
        using var person = await NewPersonAsync();
        var tag = await TagKit.AddAsync(person, "Hiring");
        var recording = await UploadAsync(person);

        var responses = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => person.PutAsync(Route(recording, tag), null)));

        responses.ShouldAllBe(r => r.StatusCode == HttpStatusCode.NoContent);
        (await TagsOnAsync(recording)).Count.ShouldBe(1);
    }

    [Test]
    public async Task Put_ShouldRecordThatAPersonAddedIt_AndDeleteThatAPersonRemovedIt()
    {
        using var person = await NewPersonAsync();
        var tag = await TagKit.AddAsync(person, "Hiring");
        var recording = await UploadAsync(person);
        await TagKit.PutOnAsync(person, recording, tag);
        await person.DeleteAsync(Route(recording, tag));

        var row = (await RowsAsync(recording)).Single();

        row.AddedBy.ShouldBe(TagActor.Person);
        row.RemovedBy.ShouldBe(TagActor.Person);
        row.RemovedAt.ShouldNotBeNull();
    }

    [Test]
    public async Task WhenTheRecordingIsSharedWithTheCaller_ShouldBe404()
    {
        using var owner = await NewPersonAsync();
        using var viewer = await NewPersonAsync();
        var recording = await UploadAsync(owner);
        var viewerId = await IdOfAsync(viewer);
        (await ShareAsync(owner, recording, viewerId)).EnsureSuccessStatusCode();
        (await OpenAsViewerAsync(viewer, recording)).StatusCode.ShouldBe(HttpStatusCode.OK);
        var theirs = await TagKit.AddAsync(viewer, "Hiring");

        (await viewer.PutAsync(Route(recording, theirs), null)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await viewer.DeleteAsync(Route(recording, theirs))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await TagsOnAsync(recording)).ShouldBeEmpty();
    }

    [Test]
    public async Task WhenTheRecordingIsDeletedOrUnknown_ShouldBe404()
    {
        using var person = await NewPersonAsync();
        var tag = await TagKit.AddAsync(person, "Hiring");
        var recording = await UploadAsync(person);
        await person.DeleteAsync($"/api/recordings/{recording}");

        (await person.PutAsync(Route(recording, tag), null)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await person.PutAsync(Route(Guid.NewGuid(), tag), null)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task WhenTheTagIsDeleted_ShouldBe404()
    {
        using var person = await NewPersonAsync();
        var tag = await TagKit.AddAsync(person, "Hiring");
        var recording = await UploadAsync(person);
        await person.DeleteAsync($"/api/tags/{tag}");

        (await person.PutAsync(Route(recording, tag), null)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task AfterTakingOffAndPuttingBack_ShouldCountOnce()
    {
        using var person = await NewPersonAsync();
        var tag = await TagKit.AddAsync(person, "Hiring");
        var recording = await UploadAsync(person);
        await TagKit.PutOnAsync(person, recording, tag);
        await person.DeleteAsync(Route(recording, tag));
        await TagKit.PutOnAsync(person, recording, tag);

        (await person.GetFromJsonAsync<TagsPageView>("/api/tags"))!.Rows.Single().Recordings.ShouldBe(1);
        (await TagsOnAsync(recording)).Count.ShouldBe(1);
        (await RowsAsync(recording)).Count.ShouldBe(2);
    }

    [Test]
    public async Task Change_ShouldSendRecordingChangedToTheOwner()
    {
        using var person = await NewPersonAsync();
        var owner = await IdOfAsync(person);
        var tag = await TagKit.AddAsync(person, "Hiring");
        var recording = await UploadAsync(person);
        // The upload's own event goes out through the bus a moment after the request; wait for them so they are not counted as ours.
        await WaitForUploadEventsAsync(recording);
        var before = SentFor(recording).Count;

        await TagKit.PutOnAsync(person, recording, tag);
        SentFor(recording).Count.ShouldBe(before + 1);
        await person.PutAsync(Route(recording, tag), null);
        SentFor(recording).Count.ShouldBe(before + 1);
        await person.DeleteAsync(Route(recording, tag));

        var sent = SentFor(recording);
        sent.Count.ShouldBe(before + 2);
        sent.ShouldAllBe(userId => userId == owner);
    }

    private async Task WaitForUploadEventsAsync(Guid recording)
    {
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        using var ticks = new PeriodicTimer(TimeSpan.FromMilliseconds(20));
        // Until at least one has come and none has for a while, so an upload that sends several is all counted before ours.
        var last = -1;
        var quiet = 0;
        while (quiet < 10)
        {
            await ticks.WaitForNextTickAsync(deadline.Token);
            var count = SentFor(recording).Count;
            quiet = count > 0 && count == last ? quiet + 1 : 0;
            last = count;
        }
    }

    private List<Guid> SentFor(Guid recording)
        => [.. Live.Sent.Where(s => s.Event is RecordingChanged c && c.RecordingId == recording).Select(s => s.UserId)];

}
