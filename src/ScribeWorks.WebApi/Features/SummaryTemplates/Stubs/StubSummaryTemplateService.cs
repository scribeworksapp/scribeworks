// A stub carries a plain note saying what replaces it, and an example endpoint URL.
#pragma warning disable S1135, S1075
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.SummaryTemplates.Contracts;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.SummaryTemplates.Stubs;

// TODO: replace with the real service, which reads and writes templates in the database, applies who may edit what (admins edit
// server templates, everyone edits their own), bumps the version on save and puts a changed built-in back to what shipped.
[RegisterPerRequest(For = typeof(ISummaryTemplateService))]
public sealed class StubSummaryTemplateService(AppDbContext db, ICurrentUser currentUser) : ISummaryTemplateService
{
    private static readonly Guid MeetingId = Guid.Parse("5b1e0c3a-0000-4a6e-9d10-000000000001");
    private static readonly Guid InterviewId = Guid.Parse("5b1e0c3a-0000-4a6e-9d10-000000000002");
    private static readonly Guid GeneralId = Guid.Parse("5b1e0c3a-0000-4a6e-9d10-000000000006");
    private static readonly Guid CustomerCallId = Guid.Parse("5b1e0c3a-0000-4a6e-9d10-000000000007");
    private static readonly Guid DebriefId = Guid.Parse("5b1e0c3a-0000-4a6e-9d10-000000000008");

    private static readonly IReadOnlyList<TemplateSection> Sections =
    [
        new("Overview", "Two or three sentences: who called and why."),
        new("Their problems", "Each problem in their words, with a time."),
    ];

    private static readonly IReadOnlyList<TryRecordingView> Recordings =
    [
        new(Guid.Parse("0193a7c2-0000-7000-8000-000000000001"), "Customer call, onboarding feedback", "Mon 24 Nov 15:15"),
    ];

    public async Task<TemplatesPageView> ListAsync()
    {
        var isAdmin = await IsAdminAsync();
        return new TemplatesPageView(
            [
                Row(MeetingId, "Meeting", TemplateKinds.BUILT_IN, false, "Several people discussing work: syncs, planning, project calls", "Overview · Key points · Decisions · Action items", true, false, null, isAdmin),
                Row(InterviewId, "Interview", TemplateKinds.BUILT_IN, true, "One side asks questions, the other answers: hiring, research, podcasts", "Overview · Topics · Notable answers · Follow-ups", true, false, null, isAdmin),
                Row(GeneralId, "General", TemplateKinds.BUILT_IN, false, "When nothing else fits", "Overview · Key points · Action items", false, true, null, isAdmin),
                Row(CustomerCallId, "Customer call", TemplateKinds.SERVER, false, "Calls with a customer about their account, feedback or a problem", "Overview · Their problems · What we promised · Follow-ups", true, false, null, isAdmin),
            ],
            [Row(DebriefId, "Candidate debrief", TemplateKinds.PERSONAL, false, "My own notes straight after a candidate interview", "Verdict · Strengths · Concerns · Next steps", true, false, "Interview", true)],
            isAdmin);
    }

    public async Task<TemplateEditorView> NewAsync()
        => new(null, "", TemplateKinds.PERSONAL, TemplateKinds.PERSONAL, await IsAdminAsync(), "", true, false, false, false, 1, [], "", true, false, false, Recordings);

    public async Task<TemplateEditorView> GetAsync(Guid id) => await EditorAsync(id);

    public async Task<TemplateEditorView> CreateAsync(SaveTemplateRequest request) => await EditorAsync(CustomerCallId);

    public async Task<TemplateEditorView> UpdateAsync(Guid id, SaveTemplateRequest request) => await EditorAsync(id);

    public Task DeleteAsync(Guid id) => Task.CompletedTask;

    public async Task<TemplateEditorView> ResetAsync(Guid id) => await EditorAsync(id);

    public async Task<TemplateEditorView> DuplicateAsync(Guid id) => await EditorAsync(DebriefId);

    private async Task<TemplateEditorView> EditorAsync(Guid id)
    {
        var isAdmin = await IsAdminAsync();
        return new TemplateEditorView(
            id, "Customer call", TemplateKinds.SERVER, TemplateKinds.SERVER, isAdmin,
            "Calls with a customer about their account, feedback or a problem.", true, false, false, false, 3, Sections,
            "You're summarising a call between our team and a customer. Don't guess at numbers or dates that weren't said.",
            isAdmin, isAdmin, false, Recordings);
    }

    private Task<bool> IsAdminAsync() => db.Users.AnyAsync(u => u.Id == currentUser.Id && u.IsAdmin);

    private static TemplateRowView Row(Guid id, string name, string kind, bool changed, string whenToUse, string sectionsLabel, bool inDetect, bool isFallback, string? duplicatedFrom, bool canManage)
        => new(id, name, kind, changed, false, whenToUse, sectionsLabel, inDetect, isFallback, duplicatedFrom, canManage, true, canManage && kind != TemplateKinds.BUILT_IN, canManage && changed);
}
