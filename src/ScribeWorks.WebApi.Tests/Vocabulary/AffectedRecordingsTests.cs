using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Vocabulary;
using ScribeWorks.WebApi.Tests.Cleanup;

namespace ScribeWorks.WebApi.Tests.Vocabulary;

[TestFixture]
public class AffectedRecordingsTests : CleanupFixture
{
    protected override bool RunsCleanupWorker => false;

    private Guid _me;

    [SetUp]
    public async Task ClearAndFindMe()
    {
        await Seed.ClearVocabularyAsync();
        _me = await Seed.UserIdAsync(ADMIN_EMAIL);
    }

    private async Task<AffectedResult> SearchAsync(string[] forms, Guid? exclude = null, Guid? only = null, DateTimeOffset? since = null, Guid? user = null)
    {
        using var scope = Factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AffectedRecordings>().ForUserAsync(user ?? _me, forms, exclude, only, since);
    }

    [Test]
    public async Task AffectedRecordings_WhenFormIsInsideAnotherWord_ShouldNotCount()
    {
        await UploadAsync(text: "the scubanets were cool and so was cube netsy");
        await UploadAsync(text: "my cube-nets friend");
        var whole = await UploadAsync(text: "We deploy to Cube Nets today.");
        var plain = await UploadAsync(text: "Cube nets are fine");

        var result = await SearchAsync(["cube nets"]);

        result.RecordingIds.ShouldBe([whole, plain], ignoreOrder: true);
        result.Count.ShouldBe(2);
        result.CountsByForm.ShouldBe(new Dictionary<string, int> { ["cube nets"] = 2 });
    }

    [Test]
    public async Task AffectedRecordings_ShouldSkipDeletedAndOtherPeoplesRecordings()
    {
        var mine = await UploadAsync(text: "zyra ticket one");
        var deleted = await UploadAsync(text: "zyra ticket two");
        (await Client.DeleteAsync($"/api/recordings/{deleted}")).EnsureSuccessStatusCode();
        using var other = ClientFor(await TestUsers.ApprovedAsync("affected-other@example.test"));
        await UploadAsync(other, "zyra ticket three");

        var result = await SearchAsync(["zyra"]);

        result.RecordingIds.ShouldBe([mine]);
    }

    [Test]
    public async Task AffectedRecordings_WhenOnlyRecordingIdIsSet_ShouldLookOnlyThere()
    {
        var a = await UploadAsync(text: "wyra in a");
        var b = await UploadAsync(text: "wyra in b");

        (await SearchAsync(["wyra"], only: b)).RecordingIds.ShouldBe([b]);
        (await SearchAsync(["wyra"], only: b, exclude: b)).Count.ShouldBe(0);
        (await SearchAsync(["wyra"], exclude: a)).RecordingIds.ShouldBe([b]);
    }

    [Test]
    public async Task AffectedRecordings_WhenFormHasPercentSign_ShouldEscapeIt()
    {
        var literal = await UploadAsync(text: "we saw 5% growth");
        await UploadAsync(text: "we saw 5 and then more growth");
        await UploadAsync(text: "a_b is not a b");

        (await SearchAsync(["5% growth"])).RecordingIds.ShouldBe([literal]);
        (await SearchAsync(["5%"])).RecordingIds.ShouldBe([literal]);
        (await SearchAsync(["a_b"])).Count.ShouldBe(1);
        (await SearchAsync(["a%b"])).Count.ShouldBe(0);
    }

    [Test]
    public async Task AffectedRecordings_WhenSinceIsSet_ShouldKeepOnlyFormsAddedAfterIt()
    {
        var old = await UploadAsync(text: "old form here");
        await Seed.TermAsync(_me, "Old", ["old form"]);
        var since = Clock.GetUtcNow().AddMinutes(1);
        Clock.Advance(TimeSpan.FromMinutes(5));
        var fresh = await UploadAsync(text: "new form here");
        await Seed.TermAsync(_me, "New", ["new form"]);

        var result = await SearchAsync(["old form", "new form", "unknown form"], since: since);

        result.RecordingIds.ShouldBe([fresh]);
        result.CountsByForm.Keys.ShouldBe(["new form"]);
        (await SearchAsync(["old form", "new form"])).RecordingIds.ShouldBe([old, fresh], ignoreOrder: true);
    }

    [Test]
    public async Task AffectedRecordings_WhenFormIsInsideUnspacedThai_ShouldFindTheRecording()
    {
        var thai = await UploadAsync(text: "แล้วก็แดชบอร์ดของกราฟานายังช้าอยู่นิดหน่อย");
        await UploadAsync(text: "ของกราฟานัยังช้า");

        var result = await SearchAsync(["กราฟานา"]);

        result.RecordingIds.ShouldBe([thai]);
        result.CountsByForm.ShouldBe(new Dictionary<string, int> { ["กราฟานา"] = 1 });
    }
}
