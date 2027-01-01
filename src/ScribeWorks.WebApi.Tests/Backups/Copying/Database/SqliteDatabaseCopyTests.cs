using System.Text;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Tests.Backups.Support;
using ScribeWorks.WebApi.Tests.Support;
using ShipLean.Backups;

namespace ScribeWorks.WebApi.Tests.Backups.Copying.Database;

[TestFixture]
[SqliteOnly("The copy of a SQLite database.")]
public class SqliteDatabaseCopyTests
{
    [Test]
    public async Task CopyAsync_WhenSqliteWithVoicePrints_ShouldHoldPeopleAndRecordingsButNoPrints()
    {
        using var host = await BackupsTestHost.StartAsync(BackupParts.Database);
        await VoiceSeed.AddPersonAsync(host, "one@example.test");
        await VoiceSeed.AddPersonAsync(host, "two@example.test");
        // The same search that the copy has to fail: the live database and its log.
        Holds(LiveBytes(host), VoiceSeed.PRINT_MARKER).ShouldBeTrue();

        var run = await host.RunAsync();

        run.State.ShouldBe(BackupRunState.Succeeded, run.Error);
        var copy = await host.ReadDatabaseAsync(run.DatabaseObjectKey!);
        Holds(copy, VoiceSeed.PRINT_MARKER).ShouldBeFalse();
        Holds(copy, "two@example.test").ShouldBeTrue();
        await using var restored = await OpenAsync(host, copy);
        (await CountAsync(restored, "Recordings")).ShouldBe(2);
        (await CountAsync(restored, "VoiceProfiles")).ShouldBe(0);
        (await CountAsync(restored, "VoiceEnrolmentChunks")).ShouldBe(0);
        // The live database keeps them.
        using var scope = host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.VoiceProfiles.CountAsync()).ShouldBe(2);
        (await db.VoiceEnrolmentChunks.CountAsync()).ShouldBe(2);
    }

    [Test]
    public async Task CopyAsync_WhenSqliteIsWrittenDuringTheCopy_ShouldHoldPeopleAndRecordingsButNoPrints()
    {
        using var host = await BackupsTestHost.StartAsync(BackupParts.Database);
        await VoiceSeed.AddPersonAsync(host, "one@example.test");
        Guid userId;
        using (var scope = host.Services.CreateScope())
        {
            userId = (await scope.ServiceProvider.GetRequiredService<AppDbContext>().VoiceProfiles.SingleAsync()).UserId;
        }

        var written = 0;
        using var stop = new CancellationTokenSource();
        var underWay = new TaskCompletionSource();
        var writer = Task.Run(async () =>
        {
            while (!stop.IsCancellationRequested)
            {
                await VoiceSeed.AddMoreAsync(host, userId);
                if (Interlocked.Increment(ref written) == 20)
                {
                    underWay.SetResult();
                }
            }
        });
        // A writer that failed ends first, and is awaited below.
        await Task.WhenAny(underWay.Task, writer);

        var before = Volatile.Read(ref written);
        var run = await host.RunAsync();
        var after = Volatile.Read(ref written);
        await stop.CancelAsync();
        await writer;

        run.State.ShouldBe(BackupRunState.Succeeded, run.Error);
        after.ShouldBeGreaterThan(before);
        var copy = await host.ReadDatabaseAsync(run.DatabaseObjectKey!);
        Holds(copy, VoiceSeed.PRINT_MARKER).ShouldBeFalse();
        await using var restored = await OpenAsync(host, copy);
        (await CountAsync(restored, "Recordings")).ShouldBeGreaterThan(before);
        (await CountAsync(restored, "VoiceProfiles")).ShouldBe(0);
        (await CountAsync(restored, "VoiceEnrolmentChunks")).ShouldBe(0);
        await using var check = restored.CreateCommand();
        check.CommandText = "PRAGMA integrity_check";
        (await check.ExecuteScalarAsync()).ShouldBe("ok");
    }

    private static bool Holds(byte[] bytes, string text) => bytes.AsSpan().IndexOf(Encoding.ASCII.GetBytes(text)) >= 0;

    private static byte[] LiveBytes(BackupsTestHost host) =>
        [.. new[] { host.DbPath, $"{host.DbPath}-wal" }.Where(File.Exists).SelectMany(ReadShared)];

    private static byte[] ReadShared(string path)
    {
        using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
        using var bytes = new MemoryStream();
        file.CopyTo(bytes);
        return bytes.ToArray();
    }

    private static async Task<SqliteConnection> OpenAsync(BackupsTestHost host, byte[] copy)
    {
        var path = Path.Combine(Path.GetDirectoryName(host.DbPath)!, "restored.db");
        await File.WriteAllBytesAsync(path, copy);
        var connection = new SqliteConnection($"Data Source={path};Pooling=False");
        await connection.OpenAsync();
        return connection;
    }

    private static async Task<long> CountAsync(SqliteConnection connection, string table)
    {
        await using var command = connection.CreateCommand();
        command.CommandText = $"SELECT count(*) FROM \"{table}\"";
        return (long)(await command.ExecuteScalarAsync())!;
    }
}
