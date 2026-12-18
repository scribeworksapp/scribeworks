namespace ScribeWorks.WebApi.Features.Transcription.Contracts;

/// <summary>A speech model a provider lists (K7, GET cloud/available). Added is true when the admin already added it.</summary>
public record AvailableCloudModelView(string ModelId, string Label, string DetailLabel, string? PriceLabel, bool Added);
