using System.Text;
using ScribeWorks.WebApi.Tests.Backups.Support;
using ShipLean.Backups;

namespace ScribeWorks.WebApi.Tests.Backups;

[TestFixture]
public class BackupsTestHostTests
{
    [Test]
    public async Task RunAsync_WhenEveryPartIsADouble_ShouldStoreABackupThatReadsBack()
    {
        using var host = await BackupsTestHost.StartAsync();
        host.Keys().ShouldBeEmpty();

        var run = await host.RunAsync();

        run.State.ShouldBe(BackupRunState.Succeeded, run.Error);
        var key = host.Keys().ShouldHaveSingleItem();
        key.ShouldBe(run.DatabaseObjectKey);
        Encoding.ASCII.GetString(await host.ReadDatabaseAsync(key)).ShouldBe("PGDMP-FAKE");
    }
}
