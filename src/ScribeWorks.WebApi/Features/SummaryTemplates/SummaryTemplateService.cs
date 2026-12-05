using System.Globalization;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Templates;
using ScribeWorks.WebApi.Features.SummaryTemplates.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.SummaryTemplates;

// Templates for real (D5, D13, D18): admins edit server templates, everyone makes and edits their own, and a member can view and
// duplicate server ones. A template a person cannot see is NotFound; one they can see but may not change is a Conflict.
[RegisterPerRequest(For = typeof(ISummaryTemplateService))]
public sealed class SummaryTemplateService(AppDbContext db, ICurrentUser currentUser, TimeProvider clock) : ISummaryTemplateService
{
    private const int RECORDINGS_OFFERED = 20;

    public async Task<TemplatesPageView> ListAsync()
    {
        var me = await MeAsync();
        var rows = await db.SummaryTemplates.AsNoTracking()
            .Where(t => t.Scope == SummaryTemplateScope.Server || t.OwnerUserId == me.Id)
            .ToListAsync();
        var sections = await SectionsOfAsync(rows.Select(r => r.Id).ToList());
        var server = rows.Where(r => r.Scope == SummaryTemplateScope.Server)
            .OrderBy(r => r.BuiltInKey == null ? 1 : 0).ThenBy(r => r.SortOrder).ThenBy(r => r.CreatedAt).ThenBy(r => r.Name, StringComparer.OrdinalIgnoreCase);
        var yours = rows.Where(r => r.Scope == SummaryTemplateScope.Personal).OrderBy(r => r.Name, StringComparer.OrdinalIgnoreCase).ThenBy(r => r.CreatedAt);
        return new TemplatesPageView([.. server.Select(r => RowOf(r, sections[r.Id], me))], [.. yours.Select(r => RowOf(r, sections[r.Id], me))], me.IsAdmin);
    }

    public async Task<TemplateEditorView> NewAsync()
    {
        var me = await MeAsync();
        return new TemplateEditorView(null, "", TemplateKinds.PERSONAL, TemplateKinds.PERSONAL, me.IsAdmin, "", true, false, false, false, 1, [], "", true, false, false, await RecordingsAsync(me.Id));
    }

    public async Task<TemplateEditorView> GetAsync(Guid id)
    {
        var me = await MeAsync();
        return await EditorAsync(await VisibleAsync(id, me), me);
    }

    public async Task<TemplateEditorView> CreateAsync(SaveTemplateRequest request)
    {
        var me = await MeAsync();
        var input = TemplateInput.From(request);
        // Members always get a personal template, whatever scope they ask for.
        var server = input.Server && me.IsAdmin;
        var template = NewRow(input.Name, input.WhenToUse, input.Instructions, input.InDetect, server, me.Id);
        db.SummaryTemplates.Add(template);
        db.SummaryTemplateSections.AddRange(input.Sections.Select((s, position) => SectionRow(template.Id, position, s.Heading, s.Instruction)));
        await db.SaveChangesAsync();
        return await EditorAsync(template, me);
    }

    public async Task<TemplateEditorView> UpdateAsync(Guid id, SaveTemplateRequest request)
    {
        var me = await MeAsync();
        var template = await VisibleAsync(id, me);
        EnsureCanEdit(template, me);
        var input = TemplateInput.From(request);
        var before = await SectionsOfAsync([id]);
        var oldSections = before[id];

        var differs = template.Name != input.Name
            || template.WhenToUse != input.WhenToUse
            || template.Instructions != input.Instructions
            || template.InDetect != input.InDetect
            || !oldSections.SequenceEqual(input.Sections);
        template.Name = input.Name;
        template.WhenToUse = input.WhenToUse;
        template.Instructions = input.Instructions;
        template.InDetect = input.InDetect;
        if (template.BuiltInKey == null && me.IsAdmin)
        {
            // An admin may move a template between "everyone" and "just me".
            template.Scope = input.Server ? SummaryTemplateScope.Server : SummaryTemplateScope.Personal;
            template.OwnerUserId = input.Server ? null : me.Id;
        }
        if (differs)
        {
            template.Version++;
            template.UpdatedAt = clock.GetUtcNow();
            if (template.BuiltInKey != null)
            {
                template.Changed = !MatchesCode(template, input);
            }
            await BuiltInSeeder.ReplaceSectionsAsync(db, id, [.. input.Sections.Select(s => (s.Heading, s.Instruction))], CancellationToken.None);
        }
        await db.SaveChangesAsync();
        return await EditorAsync(template, me);
    }

    public async Task DeleteAsync(Guid id)
    {
        var me = await MeAsync();
        var template = await VisibleAsync(id, me);
        EnsureCanEdit(template, me);
        if (template.BuiltInKey != null)
        {
            throw new BadRequestException("A built-in template can't be deleted. Change it or reset it instead.");
        }

        // Summaries keep their text and the template's name (D19); a person whose default was this template goes back to the server's.
        foreach (var user in await db.Users.Where(u => u.SummaryTemplateId == id).ToListAsync())
        {
            user.SummaryTemplateId = null;
            user.SummaryMode = null;
        }
        db.SummaryTemplateSections.RemoveRange(await db.SummaryTemplateSections.Where(s => s.TemplateId == id).ToListAsync());
        db.SummaryTemplates.Remove(template);
        await db.SaveChangesAsync();
    }

    public async Task<TemplateEditorView> ResetAsync(Guid id)
    {
        var me = await MeAsync();
        var template = await VisibleAsync(id, me);
        EnsureCanEdit(template, me);
        var code = BuiltInTemplates.All.FirstOrDefault(b => b.Key == template.BuiltInKey)
            ?? throw new ConflictException("Only a built-in template can be reset.");
        if (template.Changed || code.ContentVersion > template.BuiltInContentVersion)
        {
            template.Name = code.Name;
            template.WhenToUse = code.WhenToUse;
            template.Instructions = code.Instructions;
            template.InDetect = code.InDetect;
            template.Changed = false;
            template.BuiltInContentVersion = code.ContentVersion;
            template.Version++;
            template.UpdatedAt = clock.GetUtcNow();
            await BuiltInSeeder.ReplaceSectionsAsync(db, id, [.. code.Sections.Select(s => (s.Heading, s.Instruction))], CancellationToken.None);
            await db.SaveChangesAsync();
        }
        return await EditorAsync(template, me);
    }

    public async Task<TemplateEditorView> DuplicateAsync(Guid id)
    {
        var me = await MeAsync();
        var source = await VisibleAsync(id, me);
        var sections = (await SectionsOfAsync([id]))[id];
        var name = $"{source.Name} copy";
        var copy = NewRow(name.Length > TemplateInput.NAME_MAX ? name[..TemplateInput.NAME_MAX].TrimEnd() : name, source.WhenToUse, source.Instructions, source.InDetect, false, me.Id);
        db.SummaryTemplates.Add(copy);
        db.SummaryTemplateSections.AddRange(sections.Select((s, position) => SectionRow(copy.Id, position, s.Heading, s.Instruction)));
        await db.SaveChangesAsync();
        return await EditorAsync(copy, me);
    }

    private static bool MatchesCode(SummaryTemplate template, TemplateInput input)
    {
        var code = BuiltInTemplates.All.First(b => b.Key == template.BuiltInKey);
        return code.Name == input.Name
            && code.WhenToUse == input.WhenToUse
            && code.Instructions == input.Instructions
            && code.InDetect == input.InDetect
            && code.Sections.Select(s => new TemplateSection(s.Heading, s.Instruction)).SequenceEqual(input.Sections);
    }

    private SummaryTemplate NewRow(string name, string whenToUse, string instructions, bool inDetect, bool server, Guid ownerId)
    {
        var now = clock.GetUtcNow();
        return new SummaryTemplate
        {
            Id = Guid.NewGuid(),
            Scope = server ? SummaryTemplateScope.Server : SummaryTemplateScope.Personal,
            OwnerUserId = server ? null : ownerId,
            Name = name,
            WhenToUse = whenToUse,
            Instructions = instructions,
            InDetect = inDetect,
            CreatedAt = now,
            UpdatedAt = now,
        };
    }

    private static SummaryTemplateSection SectionRow(Guid templateId, int position, string heading, string instruction)
        => new() { TemplateId = templateId, Position = position, Heading = heading, Instruction = instruction };

    private async Task<SummaryTemplate> VisibleAsync(Guid id, Person me)
        => await db.SummaryTemplates.SingleOrDefaultAsync(t => t.Id == id && (t.Scope == SummaryTemplateScope.Server || t.OwnerUserId == me.Id))
            ?? throw new NotFoundException("Template not found.");

    private static void EnsureCanEdit(SummaryTemplate template, Person me)
    {
        if (!CanEdit(template, me))
        {
            throw new ConflictException("Only an admin can change a server template. Duplicate it to make your own.");
        }
    }

    private static bool CanEdit(SummaryTemplate template, Person me)
        => template.Scope == SummaryTemplateScope.Server ? me.IsAdmin : template.OwnerUserId == me.Id;

    private async Task<Person> MeAsync()
    {
        var id = currentUser.Id ?? throw new InvalidOperationException("Templates are always reached by a signed-in person.");
        var isAdmin = await db.Users.AsNoTracking().AnyAsync(u => u.Id == id && u.IsAdmin);
        return new Person(id, isAdmin);
    }

    private async Task<Dictionary<Guid, List<TemplateSection>>> SectionsOfAsync(IReadOnlyCollection<Guid> ids)
    {
        var found = (await db.SummaryTemplateSections.AsNoTracking().Where(s => ids.Contains(s.TemplateId)).ToListAsync())
            .GroupBy(s => s.TemplateId)
            .ToDictionary(g => g.Key, g => g.OrderBy(s => s.Position).Select(s => new TemplateSection(s.Heading, s.Instruction)).ToList());
        return ids.ToDictionary(id => id, id => found.GetValueOrDefault(id) ?? []);
    }

    private static string KindOf(SummaryTemplate t)
    {
        if (t.BuiltInKey != null)
        {
            return TemplateKinds.BUILT_IN;
        }
        return t.Scope == SummaryTemplateScope.Server ? TemplateKinds.SERVER : TemplateKinds.PERSONAL;
    }

    private static bool UpdateAvailable(SummaryTemplate t)
        => t.BuiltInKey != null && t.Changed && (BuiltInTemplates.All.FirstOrDefault(b => b.Key == t.BuiltInKey)?.ContentVersion ?? 0) > t.BuiltInContentVersion;

    private static TemplateRowView RowOf(SummaryTemplate t, IReadOnlyList<TemplateSection> sections, Person me)
    {
        var canEdit = CanEdit(t, me);
        return new TemplateRowView(
            t.Id, t.Name, KindOf(t), t.Changed, UpdateAvailable(t), t.WhenToUse, string.Join(" · ", sections.Select(s => s.Heading)),
            t.InDetect, t.BuiltInKey == BuiltInTemplates.GENERAL,
#pragma warning disable S1135 // A plain TODO marks the stand-in.
            // TODO: needs a column on the template row to remember what it was copied from; always null until there is one.
#pragma warning restore S1135
            null,
            canEdit, true, canEdit && t.BuiltInKey == null, canEdit && t.Changed);
    }

    private async Task<TemplateEditorView> EditorAsync(SummaryTemplate t, Person me)
    {
        var sections = (await SectionsOfAsync([t.Id]))[t.Id];
        var canEdit = CanEdit(t, me);
        return new TemplateEditorView(
            t.Id, t.Name, KindOf(t), t.Scope == SummaryTemplateScope.Server ? TemplateKinds.SERVER : TemplateKinds.PERSONAL, me.IsAdmin,
            t.WhenToUse, t.InDetect, t.BuiltInKey == BuiltInTemplates.GENERAL, t.Changed, UpdateAvailable(t), t.Version, sections, t.Instructions,
            canEdit, canEdit && t.BuiltInKey == null, canEdit && t.Changed, await RecordingsAsync(me.Id));
    }

    private async Task<IReadOnlyList<TryRecordingView>> RecordingsAsync(Guid userId)
    {
        var recent = await db.Recordings.AsNoTracking()
            .Where(r => r.UserId == userId && r.DeletedAt == null)
            .OrderByDescending(r => r.RecordedAt)
            .Take(RECORDINGS_OFFERED)
            .Select(r => new { r.Id, r.Title, r.RecordedAt, r.RecordedOffsetMinutes })
            .ToListAsync();
        return [.. recent.Select(r => new TryRecordingView(r.Id, r.Title, r.RecordedAt.ToOffset(TimeSpan.FromMinutes(r.RecordedOffsetMinutes)).ToString("ddd d MMM HH:mm", CultureInfo.InvariantCulture)))];
    }

    private sealed record Person(Guid Id, bool IsAdmin);
}
