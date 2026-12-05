namespace ScribeWorks.WebApi.Features.SummaryTemplates.Contracts;

// The W15 editor for one template: GET /api/summary-templates/{id}, GET /api/summary-templates/new (blank, id null), and the reply to create, update, reset and duplicate. Scope is server or personal; canChooseScope is true for admins only; recordings are what Try it can pick.
public sealed record TemplateEditorView(Guid? Id, string Name, string Kind, string Scope, bool CanChooseScope, string WhenToUse, bool InDetect, bool IsFallback, bool Changed, bool UpdateAvailable, int Version, IReadOnlyList<TemplateSection> Sections, string Instructions, bool CanEdit, bool CanDelete, bool CanReset, IReadOnlyList<TryRecordingView> Recordings);
