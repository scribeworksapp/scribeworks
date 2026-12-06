using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Tests.Support;
using ScribeWorks.WebApi.Features.Speakers;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Tests.Speakers;

// A row the runner can't mark running must end as failed, not be picked again for ever, and must not hold up the next one.
[TestFixture]
public class BadRowTests : SpeakerJobsFixture
{
    [Test]
    public async Task Job_WhenTheRowCannotBeMarkedRunning_ShouldBeFailedAndTheNextOneStillRuns()
    {
        var bad = await CreateSettledAsync("bad-row");
        await InstallRefuseRunningTriggerAsync(bad);
        try
        {
            (await Client.PostAsync($"/api/recordings/{bad}/speakers/identify", JsonContent.Create(new { keepFixes = false, expectedSpeakers = (int?)null })))
                .EnsureSuccessStatusCode();

            var read = await WaitForStateAsync(bad, SpeakersState.Failed);

            read.Error.ShouldBe(SpeakerJobRunner.GENERIC_FAILURE);
            var next = await CreateWithAudioAsync("bad-row-next");
            await WaitForStateAsync(next, SpeakersState.Done);
            CallsFor(bad).Count.ShouldBe(1);
        }
        finally
        {
            await DropRefuseRunningTriggerAsync();
        }
    }

    // Fault injection: the one thing the public API can't do is make the database refuse a write.
    private async Task InstallRefuseRunningTriggerAsync(Guid bad)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await using var connection = db.Database.GetDbConnection();
        if (connection.State != System.Data.ConnectionState.Open)
        {
            await connection.OpenAsync();
        }

        await using var command = connection.CreateCommand();
        if (TestPostgresDatabases.IsEnabled)
        {
            command.CommandText =
                $"""
                CREATE OR REPLACE FUNCTION refuse_running_trigger() RETURNS trigger AS $body$
                BEGIN
                  IF upper(NEW."Id"::text) = upper('{bad:D}') AND NEW."SpeakersState" = '{SpeakersState.Running}' THEN
                    RAISE EXCEPTION 'refused on purpose' USING ERRCODE = '23505';
                  END IF;
                  RETURN NEW;
                END;
                $body$ LANGUAGE plpgsql;
                CREATE TRIGGER refuse_running BEFORE UPDATE ON "Recordings"
                    FOR EACH ROW EXECUTE FUNCTION refuse_running_trigger();
                """;
        }
        else
        {
            command.CommandText =
                $"""
                CREATE TRIGGER refuse_running BEFORE UPDATE ON Recordings WHEN upper(NEW.Id) = upper('{bad:D}') AND NEW.SpeakersState = '{SpeakersState.Running}'
                BEGIN SELECT RAISE(ABORT, 'refused on purpose'); END
                """;
        }

        await command.ExecuteNonQueryAsync();
    }

    private async Task DropRefuseRunningTriggerAsync()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await using var connection = db.Database.GetDbConnection();
        if (connection.State != System.Data.ConnectionState.Open)
        {
            await connection.OpenAsync();
        }

        await using var command = connection.CreateCommand();
        command.CommandText = TestPostgresDatabases.IsEnabled
            ? """DROP TRIGGER IF EXISTS refuse_running ON "Recordings"; DROP FUNCTION IF EXISTS refuse_running_trigger();"""
            : """DROP TRIGGER refuse_running""";
        await command.ExecuteNonQueryAsync();
    }
}
