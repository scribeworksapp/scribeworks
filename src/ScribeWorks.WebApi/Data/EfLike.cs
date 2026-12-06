using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;

namespace ScribeWorks.WebApi.Data;

public static class EfLike
{
    public static Expression<Func<Recording, bool>> RecordingTitleOrSummary(AppDbContext db, string needle, bool useILike)
        => useILike ? RecordingTitleOrSummaryILike(db, needle) : RecordingTitleOrSummaryLike(db, needle);

    public static Expression<Func<RecordingSegment, bool>> SegmentText(string like, bool useILike)
        => useILike
            ? s => EF.Functions.ILike(s.Text, like, "\\")
            : s => EF.Functions.Like(s.Text, like, "\\");

    private static Expression<Func<Recording, bool>> RecordingTitleOrSummaryLike(AppDbContext db, string needle)
        => r => EF.Functions.Like(r.Title, needle, "\\")
            || db.Summaries.Any(s => s.RecordingId == r.Id
                && db.SummaryVersions.Any(v => v.RecordingId == r.Id && v.Number == s.CurrentVersionNumber && EF.Functions.Like(v.Markdown, needle, "\\")));

    private static Expression<Func<Recording, bool>> RecordingTitleOrSummaryILike(AppDbContext db, string needle)
        => r => EF.Functions.ILike(r.Title, needle, "\\")
            || db.Summaries.Any(s => s.RecordingId == r.Id
                && db.SummaryVersions.Any(v => v.RecordingId == r.Id && v.Number == s.CurrentVersionNumber && EF.Functions.ILike(v.Markdown, needle, "\\")));
}