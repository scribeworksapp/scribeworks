using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;

namespace ScribeWorks.WebApi.Tests.Summaries;

// Reads summary state back, for tests of work only the worker does or before the read side exists. One of the allowed
// database exceptions (see ApiTestFixture). Everything is read without tracking.
public sealed class SummaryProbe(IServiceProvider services)
{
    // Null when the recording has no summary row.
    public async Task<SummarySnapshot?> ReadAsync(Guid recordingId)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var summary = await db.Summaries.AsNoTracking().SingleOrDefaultAsync(s => s.RecordingId == recordingId);
        if (summary == null)
        {
            return null;
        }
        var versions = await db.SummaryVersions.AsNoTracking().Where(v => v.RecordingId == recordingId).OrderBy(v => v.Number).ToListAsync();
        var parts = await db.SummaryParts.AsNoTracking().Where(p => p.RecordingId == recordingId).OrderBy(p => p.Index).ToListAsync();
        return new SummarySnapshot(summary, versions, parts);
    }

    // The id of a person by email, so a test can compare it with a requester or a version's author.
    public async Task<Guid> UserIdAsync(string email)
    {
        using var scope = services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users.AsNoTracking().Where(u => u.Email == email).Select(u => u.Id).SingleAsync();
    }

    public async Task<int> CountAsync()
    {
        using var scope = services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Summaries.CountAsync();
    }
}
