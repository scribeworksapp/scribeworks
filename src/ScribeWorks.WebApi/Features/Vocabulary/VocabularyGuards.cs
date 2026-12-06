using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Vocabulary.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Vocabulary;

// The real checks of the vocabulary endpoints, kept when wave 1 replaces the stubs: 403 for a non-admin writing the server list,
// 404 for a word or recording that isn't the caller's, and 400 with the field named. Each Check returns the checked value.
[RegisterPerRequest]
public sealed class VocabularyGuards(AppDbContext db, ICurrentUser currentUser)
{
    public const int MAX_CSV_BYTES = 1_048_576;
    public const int MAX_CSV_ROWS = 5_000;
    public const int MAX_WRITE_AS = 200;
    public const int MAX_NOTE = 500;
    public const int MAX_FORMS = 20;

    private static readonly string[] Lists = ["mine", "server"];
    private static readonly string[] Sources = ["typed", "transcript", "csv"];

    public static string CheckList(string? list) =>
        list != null && Lists.Contains(list) ? list : throw new BadRequestException("Choose your words or the server's.", "list");

    public async Task CheckAddAsync(AddTermRequest? request)
    {
        var body = request ?? throw new BadRequestException("Send the word to add.");
        var list = CheckList(body.List);
        await RequireAdminForServerAsync(list);
        CheckTerm(body.WriteAs, body.HeardAs, body.Note);
        if (body.Source == null || !Sources.Contains(body.Source))
        {
            throw new BadRequestException("Say where the word came from: typed, transcript or csv.", "source");
        }
        await RequireOwnRecordingsAsync(body.CleanUpRecordingIds ?? []);
    }

    public async Task CheckChangeAsync(Guid id, UpdateTermRequest? request)
    {
        await CheckDeleteAsync(id);
        var body = request ?? throw new BadRequestException("Send the changes to make.");
        CheckTerm(body.WriteAs, body.HeardAs, body.Note);
    }

    public async Task CheckDeleteAsync(Guid id)
    {
        var term = await db.VocabularyTerms.AsNoTracking().SingleOrDefaultAsync(t => t.Id == id);
        if (term == null || (term.OwnerUserId != null && term.OwnerUserId != currentUser.Id))
        {
            throw new NotFoundException("That word isn't in your vocabulary.");
        }
        if (term.OwnerUserId == null)
        {
            await RequireAdminForServerAsync("server");
        }
    }

    public static IReadOnlyList<string> CheckHeard(IReadOnlyList<string>? heard) =>
        heard is { Count: > 0 } && heard.All(f => !string.IsNullOrWhiteSpace(f))
            ? heard
            : throw new BadRequestException("Give at least one heard-as form.", "heard");

    public async Task<IReadOnlyList<Guid>> CheckRecleanAsync(RecleanRequest? request)
    {
        var ids = request?.RecordingIds;
        if (ids is not { Count: > 0 })
        {
            throw new BadRequestException("Choose at least one recording.", "recordingIds");
        }
        await RequireOwnRecordingsAsync(ids);
        return ids;
    }

    public async Task CheckImportAsync(ImportRequest? request)
    {
        var body = request ?? throw new BadRequestException("Send the list and the CSV.");
        await RequireAdminForServerAsync(CheckList(body.List));
        if (string.IsNullOrWhiteSpace(body.Csv))
        {
            throw new BadRequestException("The CSV is empty.", "csv");
        }
        if (System.Text.Encoding.UTF8.GetByteCount(body.Csv) > MAX_CSV_BYTES)
        {
            throw new BadRequestException("The CSV is over 1 MB. Split it into smaller files.", "csv");
        }
        // Lines after the header; a trailing newline adds none.
        var rows = body.Csv.Split('\n').Count(l => !string.IsNullOrWhiteSpace(l)) - 1;
        if (rows > MAX_CSV_ROWS)
        {
            throw new BadRequestException("The CSV has more than 5,000 rows. Split it into smaller files.", "csv");
        }
    }

    private static void CheckTerm(string? writeAs, IReadOnlyList<string>? heardAs, string? note)
    {
        if (string.IsNullOrWhiteSpace(writeAs))
        {
            throw new BadRequestException("Write the word the way it should appear.", "writeAs");
        }
        if (writeAs.Length > MAX_WRITE_AS)
        {
            throw new BadRequestException("That word is too long. Keep it under 200 characters.", "writeAs");
        }
        if (heardAs != null && (heardAs.Count > MAX_FORMS || heardAs.Any(f => string.IsNullOrWhiteSpace(f) || f.Length > MAX_WRITE_AS)))
        {
            throw new BadRequestException("Give up to 20 heard-as forms, none of them blank.", "heardAs");
        }
        if (note is { Length: > MAX_NOTE })
        {
            throw new BadRequestException("The note is too long. Keep it under 500 characters.", "note");
        }
    }

    public async Task RequireAdminForServerAsync(string list)
    {
        if (list == "server" && !await db.Users.AsNoTracking().AnyAsync(u => u.Id == currentUser.Id && u.IsAdmin))
        {
            throw new ForbiddenException("Only admins can change the server's vocabulary.");
        }
    }

    private async Task RequireOwnRecordingsAsync(IReadOnlyList<Guid> ids)
    {
        var distinct = ids.Distinct().ToList();
        var own = await db.Recordings.AsNoTracking().CountAsync(r => distinct.Contains(r.Id) && r.UserId == currentUser.Id && r.DeletedAt == null);
        if (own != distinct.Count)
        {
            throw new NotFoundException("One of those recordings isn't yours.");
        }
    }
}
