using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Ai.Settings;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Features.SummarySettings.Contracts;
using ScribeWorks.WebApi.Features.Tags;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.SummarySettings;

// Settings › Summaries: the server default for new people and each person's own default. The model is set in Settings › AI (D17).
[RegisterPerRequest(For = typeof(ISummarySettingsService))]
public sealed class SummarySettingsService(
    AppDbContext db,
    ICurrentUser currentUser,
    ILlmSettings llmSettings,
    ILlmRouter router,
    IAiSettingsService aiSettings,
    ITemplateCatalog templates,
    IBackfillService backfill,
    IRecordingTags recordingTags) : ISummarySettingsService
{
    private const string TAGS_NOTE = "The summary model also gets the names and descriptions of your tags, except tags with no description.";

    public async Task<SummarySettingsView> GetAsync()
    {
        var user = await CurrentUserAsync();
        var setup = await llmSettings.GetAsync(CancellationToken.None);
        var choices = await ChoicesAsync(user.Id);

        var admin = user.IsAdmin ? await AdminPartAsync(setup, choices) : null;
        return new SummarySettingsView(user.IsAdmin, YourDefaultOf(user, setup, choices), await PrivacyAsync(user.Id), admin);
    }

    public async Task<SummarySettingsView> UpdateAsync(UpdateSummarySettingsRequest request)
    {
        var user = await CurrentUserAsync();
        var mode = ParseMode(request.NewPeopleMode, "newPeopleMode");
        var templateId = await FixedTemplateAsync(mode, request.NewPeopleTemplateId, user.Id, "newPeopleTemplateId", serverOnly: true);

        var row = await db.LlmSettings.SingleOrDefaultAsync(r => r.Id == LlmSettingsRow.SINGLE_ID);
        if (row == null)
        {
            row = new LlmSettingsRow();
            db.LlmSettings.Add(row);
        }
        row.AutoSummarise = request.AutoSummarise;
        row.DefaultMode = mode;
        row.DefaultTemplateId = templateId;
        await db.SaveChangesAsync();
        return await GetAsync();
    }

    public async Task<SummarySettingsView> UpdateMineAsync(MySummaryDefaultRequest request)
    {
        var current = await CurrentUserAsync();
        var mode = ParseMode(request.Mode, "mode");
        var templateId = await FixedTemplateAsync(mode, request.TemplateId, current.Id, "templateId", serverOnly: false);

        var user = await db.Users.SingleAsync(u => u.Id == current.Id);
        user.SummaryMode = mode;
        user.SummaryTemplateId = templateId;
        await db.SaveChangesAsync();
        return await GetAsync();
    }

    private async Task<(Guid Id, bool IsAdmin, SummaryMode? Mode, Guid? TemplateId)> CurrentUserAsync()
    {
        var id = currentUser.Id ?? throw new InvalidOperationException("Settings need a signed-in person.");
        var user = await db.Users.AsNoTracking().SingleAsync(u => u.Id == id);
        return (user.Id, user.IsAdmin, user.SummaryMode, user.SummaryTemplateId);
    }

    private async Task<IReadOnlyList<DefaultChoiceView>> ChoicesAsync(Guid userId)
    {
        var usable = await templates.UsableByAsync(userId, CancellationToken.None);
        var ids = usable.Select(t => t.Id).ToList();
        var rows = await db.SummaryTemplates.AsNoTracking().Where(t => ids.Contains(t.Id)).ToDictionaryAsync(t => t.Id);
        return [.. usable.Select(t => new DefaultChoiceView(t.Id, t.Name, KindOf(rows.GetValueOrDefault(t.Id)), t.InDetect))];
    }

    private static string KindOf(SummaryTemplate? row) => row switch
    {
        { Scope: SummaryTemplateScope.Personal } => "personal",
        { BuiltInKey: not null } => "builtIn",
        _ => "server",
    };

    private static YourDefaultView YourDefaultOf(
        (Guid Id, bool IsAdmin, SummaryMode? Mode, Guid? TemplateId) user,
        LlmSetup setup,
        IReadOnlyList<DefaultChoiceView> choices)
    {
        var mode = user.Mode ?? setup.DefaultMode;
        var templateId = user.Mode == null ? setup.DefaultTemplateId : user.TemplateId;
        var chosen = mode == SummaryMode.Fixed ? choices.FirstOrDefault(c => c.Id == templateId) : null;
        return chosen == null
            ? new YourDefaultView(SummaryModes.DETECT, null, null, choices)
            : new YourDefaultView(SummaryModes.FIXED, chosen.Id, chosen.Name, choices);
    }

    // The note is the one Settings › AI shows; summaries are set up when the Summary task has a model.
    private async Task<PrivacyView> PrivacyAsync(Guid userId)
    {
        var ai = await aiSettings.GetAsync();
        var isSetUp = await router.RouteAsync(LlmTask.Summary, null, CancellationToken.None) != null;
        var adminName = await db.Users.AsNoTracking()
            .Where(u => u.IsAdmin && u.State == UserState.Approved)
            .OrderBy(u => u.CreatedAt)
            .Select(u => u.Name)
            .FirstOrDefaultAsync();
        var note = (await recordingTags.OfferedAsync(userId)).Count > 0 ? $"{ai.PrivacyNote} {TAGS_NOTE}".Trim() : ai.PrivacyNote;
        return new PrivacyView(isSetUp, note, adminName);
    }

    private async Task<AdminSettingsView> AdminPartAsync(LlmSetup setup, IReadOnlyList<DefaultChoiceView> choices)
    {
        var fixedChoice = setup.DefaultMode == SummaryMode.Fixed ? choices.FirstOrDefault(c => c.Id == setup.DefaultTemplateId) : null;
        var defaults = new AdminDefaultsView(
            setup.AutoSummarise,
            fixedChoice == null ? SummaryModes.DETECT : SummaryModes.FIXED,
            fixedChoice?.Id,
            fixedChoice?.Name,
            await backfill.StatusAsync());
        return new AdminSettingsView(defaults);
    }

    private static SummaryMode ParseMode(string mode, string field) => mode switch
    {
        SummaryModes.DETECT => SummaryMode.Detect,
        SummaryModes.FIXED => SummaryMode.Fixed,
        _ => throw new BadRequestException("Choose Detect or a fixed template.", field),
    };

    // The template a fixed default points at: it must exist and be one the person can use; the server's default must be a server
    // template, since it applies to people who can't see another person's own.
    private async Task<Guid?> FixedTemplateAsync(SummaryMode mode, Guid? templateId, Guid userId, string field, bool serverOnly)
    {
        if (mode == SummaryMode.Detect)
        {
            return null;
        }
        if (templateId == null || await templates.FindAsync(templateId.Value, userId, CancellationToken.None) == null)
        {
            throw new BadRequestException("Choose a template you can use.", field);
        }
        if (serverOnly && !await db.SummaryTemplates.AnyAsync(t => t.Id == templateId && t.Scope == SummaryTemplateScope.Server))
        {
            throw new BadRequestException("Choose a server template.", field);
        }
        return templateId;
    }
}
