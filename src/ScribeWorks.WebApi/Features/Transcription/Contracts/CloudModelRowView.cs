namespace ScribeWorks.WebApi.Features.Transcription.Contracts;

/// <summary>A hosted speech model the admin added (K7). PriceLabel is per hour of audio.</summary>
public record CloudModelRowView(
    string Ref,
    Guid ProviderId,
    string ProviderName,
    string ModelId,
    string ModelLabel,
    string LanguagesLabel,
    string? PriceLabel,
    bool Offered,
    bool IsDefault);
