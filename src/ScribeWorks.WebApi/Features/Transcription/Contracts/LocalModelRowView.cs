namespace ScribeWorks.WebApi.Features.Transcription.Contracts;

/// <summary>A local speech model row (K7). Place is "not_downloaded", "downloading", "in_bucket" or "on_instance"; GreyedReason says why CanOffer is false.</summary>
public record LocalModelRowView(
    string Ref,
    string Id,
    string Name,
    string LanguagesLabel,
    string SizeLabel,
    string NeedsLabel,
    string Place,
    int? ProgressPct,
    bool Offered,
    bool IsDefault,
    bool CanOffer,
    string? GreyedReason);
