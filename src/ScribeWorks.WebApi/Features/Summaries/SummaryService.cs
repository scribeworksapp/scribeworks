using System.Text;
using System.Text.RegularExpressions;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Features.Ai.RecordingAi;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Ai.Settings;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Summaries.Contracts;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Summaries;

// The caller's summaries (C1, C2). Everything starts by finding the recording among the caller's own, so someone else's is a 404.
// Summarise only queues: the worker makes the version. Edit and Restore each add a version and never delete one (D4).
[RegisterPerRequest(For = typeof(ISummaryService))]
public partial class SummaryService(
    AppDbContext db,
    ICurrentUser currentUser,
    ISummaryViews views,
    ISummaryQueue queue,
    ITranscriptExport transcripts,
    ILlmRouter router,
    IModelsInUse modelsInUse,
    IAiCaller caller,
    TimeProvider clock) : ISummaryService
{
    public async Task<SummaryCardView> GetAsync(Guid recordingId)
    {
        await FindRecordingAsync(recordingId);
        return await views.CardAsync(recordingId);
    }

    public async Task<SummaryCardView> SummariseAsync(Guid recordingId, Guid? templateId, ModelRefView? model)
    {
        var userId = UserId;
        await FindRecordingAsync(recordingId);
        var picked = await PickedModelAsync(model);
        await queue.EnqueueAsync(new SummaryJob(recordingId, SummaryJobReason.Requested, templateId, userId, picked));
        return await views.CardAsync(recordingId);
    }

    // A Regenerate pick (D8, D13): it has to resolve, and a member may only pick a model a task already uses. An admin may pick any.
    private async Task<ModelRef?> PickedModelAsync(ModelRefView? model)
    {
        if (model == null)
        {
            return null;
        }

        var picked = new ModelRef(model.ProviderId, model.ModelId);
        if (await router.ResolveAsync(picked, CancellationToken.None) == null)
        {
            throw new BadRequestException("unknown_model", "model");
        }

        if (!caller.IsAdmin && !(await modelsInUse.ListAsync(CancellationToken.None)).Any(m => m.Model.Ref == picked))
        {
            throw new BadRequestException("model_not_allowed", "model");
        }

        return picked;
    }

    public async Task<SummaryCardView> EditAsync(Guid recordingId, string markdown)
    {
        var userId = UserId;
        await FindRecordingAsync(recordingId);
        if (string.IsNullOrWhiteSpace(markdown))
        {
            throw new BadRequestException("The summary cannot be blank.");
        }
        var (summary, current) = await CurrentOfAsync(recordingId) ?? throw new ConflictException("There is no summary to edit yet.");

        AddVersion(summary, new SummaryVersion
        {
            RecordingId = recordingId,
            Markdown = markdown.Replace("\r\n", "\n").Trim() + "\n",
            Kind = SummaryVersionKind.Edited,
            TemplateId = current.TemplateId ?? summary.TemplateId,
            TemplateName = current.TemplateName,
            TemplateVersion = current.TemplateVersion,
            Detected = current.Detected,
            SuggestedTitle = current.SuggestedTitle,
            ByUserId = userId,
        });
        await db.SaveChangesAsync();
        return await views.CardAsync(recordingId);
    }

    public async Task<SummaryVersionsView> VersionsAsync(Guid recordingId)
    {
        var recording = await FindRecordingAsync(recordingId);
        var summary = await db.Summaries.AsNoTracking().SingleOrDefaultAsync(s => s.RecordingId == recordingId);
        var versions = await db.SummaryVersions.AsNoTracking().Where(v => v.RecordingId == recordingId).OrderBy(v => v.Number).ToListAsync();
        var people = versions.Where(v => v.ByUserId != null).Select(v => v.ByUserId!.Value).Distinct().ToList();
        var names = await db.Users.AsNoTracking().Where(u => people.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.Name);
        var rows = versions
            .OrderByDescending(v => v.Number)
            .Select(v => new SummaryVersionRow(
                v.Number,
                SummaryLabels.VersionLabel(versions, v),
                ByLabel(v, names),
                SummaryLabels.Moment(v.MadeAt, recording.RecordedOffset),
                v.Number == summary?.CurrentVersionNumber,
                SummaryLabels.Preview(v.Markdown)))
            .ToList();
        return new SummaryVersionsView(rows);
    }

    public async Task<SummaryCardView> RestoreAsync(Guid recordingId, int number)
    {
        var userId = UserId;
        await FindRecordingAsync(recordingId);
        var summary = await db.Summaries.SingleOrDefaultAsync(s => s.RecordingId == recordingId);
        var old = summary == null ? null : await db.SummaryVersions.AsNoTracking().SingleOrDefaultAsync(v => v.RecordingId == recordingId && v.Number == number);
        if (summary == null || old == null)
        {
            throw new NotFoundException("Version not found.");
        }

        AddVersion(summary, new SummaryVersion
        {
            RecordingId = recordingId,
            Markdown = old.Markdown,
            Kind = old.Kind,
            TemplateId = old.TemplateId,
            TemplateName = old.TemplateName,
            TemplateVersion = old.TemplateVersion,
            Detected = old.Detected,
            Model = old.Model,
            Host = old.Host,
            Parts = old.Parts,
            SuggestedTitle = old.SuggestedTitle,
            ByUserId = userId,
        });
        // The card names the template the current text was made with, so it follows the restored version.
        summary.TemplateId = old.TemplateId ?? summary.TemplateId;
        summary.TemplateName = old.TemplateName;
        summary.TemplateVersion = old.TemplateVersion;
        summary.Detected = old.Detected;
        summary.NotSure = false;
        await db.SaveChangesAsync();
        return await views.CardAsync(recordingId);
    }

    public async Task<SummaryCardView> DismissTitleSuggestionAsync(Guid recordingId)
    {
        await FindRecordingAsync(recordingId);
        var summary = await db.Summaries.SingleOrDefaultAsync(s => s.RecordingId == recordingId) ?? throw new ConflictException("There is no summary yet.");
        summary.TitleSuggestionDismissed = true;
        await db.SaveChangesAsync();
        return await views.CardAsync(recordingId);
    }

    public async Task<SummaryFile> DownloadAsync(Guid recordingId, string format)
    {
        var recording = await FindRecordingAsync(recordingId);
        if (format is not ("md" or "txt" or "both"))
        {
            throw new BadRequestException("Format must be md, txt or both.");
        }
        var copyText = (await views.CardAsync(recordingId)).CopyText ?? throw new NotFoundException("This recording has no summary yet.");

        var name = SafeName(recording.Title);
        if (format == "txt")
        {
            return File(SummaryCopyText.Plain(copyText), "text/plain", $"{name} summary.txt");
        }
        if (format == "md")
        {
            return File(copyText, "text/markdown", $"{name} summary.md");
        }
        var transcript = Encoding.UTF8.GetString((await transcripts.ExportAsync(recordingId, "md")).Content);
        return File($"{copyText}\n---\n\n{transcript}", "text/markdown", $"{name} summary and transcript.md");
    }

    private static string ByLabel(SummaryVersion version, Dictionary<Guid, string> names)
    {
        var person = version.ByUserId is { } id && names.TryGetValue(id, out var name) ? name : null;
        if (version.Kind != SummaryVersionKind.Edited)
        {
            var model = version.Model ?? "Unknown model";
            return person == null ? model : $"{model} · asked by {person}";
        }
        return person ?? "Hand edit";
    }

    private Guid UserId => currentUser.Id ?? throw new InvalidOperationException("A summary is always reached by a signed-in person.");

    private async Task<Recording> FindRecordingAsync(Guid recordingId)
        => await db.Recordings.AsNoTracking().SingleOrDefaultAsync(r => r.Id == recordingId && r.UserId == UserId && r.DeletedAt == null)
            ?? throw new NotFoundException("Recording not found.");

    private async Task<(Summary Summary, SummaryVersion Current)?> CurrentOfAsync(Guid recordingId)
    {
        var summary = await db.Summaries.SingleOrDefaultAsync(s => s.RecordingId == recordingId);
        if (summary?.CurrentVersionNumber is not { } number)
        {
            return null;
        }
        var current = await db.SummaryVersions.AsNoTracking().SingleOrDefaultAsync(v => v.RecordingId == recordingId && v.Number == number);
        return current == null ? null : (summary, current);
    }

    // The next number is never reused, even after the worker wrote one a person never saw (LatestVersionNumber).
    private void AddVersion(Summary summary, SummaryVersion version)
    {
        var now = clock.GetUtcNow();
        summary.LatestVersionNumber++;
        summary.CurrentVersionNumber = summary.LatestVersionNumber;
        summary.UpdatedAt = now;
        version.Number = summary.LatestVersionNumber;
        version.MadeAt = now;
        db.SummaryVersions.Add(version);
    }

    private static SummaryFile File(string text, string contentType, string fileName)
        => new(new UTF8Encoding(false).GetBytes(text), $"{contentType}; charset=utf-8", fileName);

    private static string SafeName(string title)
    {
        var cleaned = UnsafeFileNameChars().Replace(title, "_").Trim(' ', '.');
        return cleaned.Length == 0 ? "recording" : cleaned;
    }

    [GeneratedRegex("[\\\\/:*?\"<>|\\p{Cc}]")]
    private static partial Regex UnsafeFileNameChars();
}
