using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Cleanup.Contracts;

/// <summary>The notice above the transcript. Kind is running, failed, partFailed, vocabularyChanged, keptRaw, off or notSetUp; Action is null when there is nothing to press.</summary>
public record CleanupBannerView([param: PhoneValues("running", "failed", "partFailed", "vocabularyChanged", "keptRaw", "off", "notSetUp")] string Kind, string Title, string Text, CleanupActionView? Action);
