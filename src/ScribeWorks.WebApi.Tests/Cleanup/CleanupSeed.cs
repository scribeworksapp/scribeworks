using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Tests.Cleanup;

// Writes and reads the clean-up and vocabulary rows only the runner or the vocabulary writer produce, through AppDbContext.
// One of the allowed database exceptions (see ApiTestFixture). Recordings and people are made the usual way; a row needs
// its recording (and a term its owner) to exist.
public sealed class CleanupSeed(IServiceProvider services, TimeProvider clock)
{
    public async Task<Guid> UserIdAsync(string email) =>
        await InScopeAsync(db => db.Users.AsNoTracking().Where(u => u.Email == email).Select(u => u.Id).SingleAsync());

    public Task SetAutoAsync(string email, bool auto) => InScopeAsync(async db =>
    {
        (await db.Users.SingleAsync(u => u.Email == email)).CleanupAuto = auto;
        await db.SaveChangesAsync();
    });

    // One CleanTranscript row in the given state, with the fields that state has filled in. Replaces an existing row.
    public async Task<CleanTranscript> TranscriptAsync(Guid recordingId, CleanTranscriptState state, Action<CleanTranscript>? change = null)
    {
        var now = clock.GetUtcNow();
        var row = new CleanTranscript
        {
            RecordingId = recordingId,
            State = state,
            RequestedMode = CleanupMode.Light,
            Reason = CleanTranscriptReason.Upload,
            QueuedAt = now,
        };
        switch (state)
        {
            case CleanTranscriptState.Running:
                row.StartedAt = now;
                row.PartsTotal = 3;
                row.PartsDone = 1;
                break;
            case CleanTranscriptState.Ready:
                Finished(row, now);
                break;
            case CleanTranscriptState.Partial:
                Finished(row, now);
                row.PartsDone = 2;
                row.FailedParts = [new FailedPart(2, 40, 59)];
                row.FailureKind = LlmFailureKind.TimedOut;
                break;
            case CleanTranscriptState.Failed:
                row.StartedAt = now;
                row.PartsTotal = 3;
                row.FailedParts = [new FailedPart(0, 0, 19), new FailedPart(1, 20, 39), new FailedPart(2, 40, 59)];
                row.FailureKind = LlmFailureKind.Unreachable;
                break;
        }
        change?.Invoke(row);
        await InScopeAsync(async db =>
        {
            db.CleanSegments.RemoveRange(await db.CleanSegments.Where(s => s.RecordingId == recordingId).ToListAsync());
            db.CleanTranscripts.RemoveRange(await db.CleanTranscripts.Where(t => t.RecordingId == recordingId).ToListAsync());
            await db.SaveChangesAsync();
            db.CleanTranscripts.Add(row);
            await db.SaveChangesAsync();
        });
        return row;
    }

    // Clean segments for a recording (the transcript row must exist).
    public Task SegmentsAsync(Guid recordingId, params CleanSegment[] segments) => InScopeAsync(async db =>
    {
        foreach (var segment in segments)
        {
            segment.RecordingId = recordingId;
        }
        db.CleanSegments.AddRange(segments);
        await db.SaveChangesAsync();
    });

    // A term with its heard-as forms; ownerUserId null is the server list. Returns the term id.
    public async Task<Guid> TermAsync(Guid? ownerUserId, string writeAs, string[]? heardAs = null, string? note = null, VocabularySource source = VocabularySource.Typed, Guid? addedBy = null, Guid? id = null)
    {
        var now = clock.GetUtcNow();
        var term = new VocabularyTerm
        {
            Id = id ?? Guid.NewGuid(),
            OwnerUserId = ownerUserId,
            WriteAs = writeAs,
            Note = note,
            Source = source,
            AddedByUserId = addedBy ?? ownerUserId ?? Guid.Empty,
            AddedAt = now,
        };
        if (term.AddedByUserId == Guid.Empty)
        {
            term.AddedByUserId = await InScopeAsync(db => db.Users.AsNoTracking().Where(u => u.IsAdmin).Select(u => u.Id).FirstAsync());
        }
        await InScopeAsync(async db =>
        {
            db.VocabularyTerms.Add(term);
            db.VocabularyHeardAs.AddRange((heardAs ?? []).Select(f => new VocabularyHeardAs { TermId = term.Id, Text = f.Trim().ToLowerInvariant(), AddedAt = now }));
            await db.SaveChangesAsync();
        });
        return term.Id;
    }

    public Task ApplicationAsync(Guid termId, Guid recordingId, int count) => InScopeAsync(async db =>
    {
        db.VocabularyApplications.Add(new VocabularyApplication { TermId = termId, RecordingId = recordingId, Count = count, LastAppliedAt = clock.GetUtcNow() });
        await db.SaveChangesAsync();
    });

    // Removes every term, form and application, so a test starts from an empty vocabulary.
    public Task ClearVocabularyAsync() => InScopeAsync(async db =>
    {
        db.VocabularyApplications.RemoveRange(await db.VocabularyApplications.ToListAsync());
        db.VocabularyHeardAs.RemoveRange(await db.VocabularyHeardAs.ToListAsync());
        db.VocabularyTerms.RemoveRange(await db.VocabularyTerms.ToListAsync());
        await db.SaveChangesAsync();
    });

    public Task<CleanTranscript?> ReadAsync(Guid recordingId) =>
        InScopeAsync(db => db.CleanTranscripts.AsNoTracking().SingleOrDefaultAsync(t => t.RecordingId == recordingId));

    public Task<List<CleanSegment>> ReadSegmentsAsync(Guid recordingId) =>
        InScopeAsync(db => db.CleanSegments.AsNoTracking().Where(s => s.RecordingId == recordingId).OrderBy(s => s.Index).ToListAsync());

    public Task<int> ReadApplicationCountAsync(Guid recordingId, Guid termId) =>
        InScopeAsync(db => db.VocabularyApplications.AsNoTracking().Where(a => a.RecordingId == recordingId && a.TermId == termId).Select(a => a.Count).SingleOrDefaultAsync());

    private static void Finished(CleanTranscript row, DateTimeOffset now)
    {
        row.StartedAt = now;
        row.CleanedAt = now;
        row.Mode = row.RequestedMode;
        row.ModelName = "test-model";
        row.PartsTotal = 3;
        row.PartsDone = 3;
        row.RemovedWords = 12;
        row.Rewrites = 4;
        row.VocabularyFixes = 2;
        row.KeptRawCount = 1;
    }

    private async Task<T> InScopeAsync<T>(Func<AppDbContext, Task<T>> action)
    {
        using var scope = services.CreateScope();
        return await action(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    private Task InScopeAsync(Func<AppDbContext, Task> action) => InScopeAsync(async db =>
    {
        await action(db);
        return 0;
    });
}
