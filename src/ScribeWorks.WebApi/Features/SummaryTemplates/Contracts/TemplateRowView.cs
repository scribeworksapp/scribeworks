namespace ScribeWorks.WebApi.Features.SummaryTemplates.Contracts;

// One row of W14. Kind is builtIn, server or personal; sectionsLabel is the headings joined with " · "; the can* flags are what this person may do.
public sealed record TemplateRowView(Guid Id, string Name, string Kind, bool Changed, bool UpdateAvailable, string WhenToUse, string SectionsLabel, bool InDetect, bool IsFallback, string? DuplicatedFromName, bool CanEdit, bool CanDuplicate, bool CanDelete, bool CanReset);
