namespace ScribeWorks.WebApi.Features.Cleanup.Contracts;

/// <summary>The notice above the transcript. Kind is running, failed, partFailed, vocabularyChanged, keptRaw, off or notSetUp; Action is null when there is nothing to press.</summary>
public record CleanupBannerView(string Kind, string Title, string Text, CleanupActionView? Action);
