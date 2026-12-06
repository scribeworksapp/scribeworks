using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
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
        await ExecuteAsync(
            $"CREATE TRIGGER refuse_running BEFORE UPDATE ON Recordings WHEN upper(NEW.Id) = upper('{bad}') AND NEW.SpeakersState = '{SpeakersState.Running}' "
            + "BEGIN SELECT RAISE(ABORT, 'refused on purpose'); END");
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
            await ExecuteAsync("DROP TRIGGER refuse_running");
        }
    }

    // Fault injection: the one thing the public API can't do is make the database refuse a write.
    private async Task ExecuteAsync(string sql)
    {
        using var scope = Factory.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.ExecuteSqlRawAsync(sql);
    }
}
