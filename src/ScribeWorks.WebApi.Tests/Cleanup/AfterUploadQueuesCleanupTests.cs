using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Tests.Ai.Kit;

namespace ScribeWorks.WebApi.Tests.Cleanup;

// Which uploads get a clean-up row. Tests assert that a row exists, never its state, so they stay green once the worker runs.
[TestFixture]
public class AfterUploadQueuesCleanupTests : CleanupFixture
{
    [Test]
    public async Task Upload_WhenCleanupAutoIsOnAndModelIsSet_ShouldCreateACleanupRow()
    {
        var id = await UploadAsync();

        var row = await Seed.ReadAsync(id);
        row.ShouldNotBeNull();
        row.Reason.ShouldBe(CleanTranscriptReason.Upload);
        row.RequestedMode.ShouldBe(CleanupMode.Light);
    }

    [Test]
    public async Task Upload_WhenCleanupAutoIsOff_ShouldNotCreateACleanupRow()
    {
        var person = await TestUsers.ApprovedAsync("quiet@example.test");
        await Seed.SetAutoAsync(person, false);

        var id = await UploadAsync(ClientFor(person));

        (await Seed.ReadAsync(id)).ShouldBeNull();
    }

    [Test]
    public async Task Upload_WhenNoModelIsSet_ShouldNotCreateACleanupRow()
    {
        await Ai.ClearTasksAsync();

        var id = await UploadAsync();

        (await Seed.ReadAsync(id)).ShouldBeNull();
    }
}
