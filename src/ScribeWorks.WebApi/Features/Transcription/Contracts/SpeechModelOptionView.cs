using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Transcription.Contracts;

/// <summary>One speech model the phone may offer (K6). Ref is the K2 string; Where is "server" for a local model and "cloud" for a hosted one.</summary>
public record SpeechModelOptionView(
    string Ref,
    string Name,
    [param: PhoneValues("server", "cloud")] string Where,
    string? ProviderName,
    string? ProviderHost,
    string DetailLabel,
    IReadOnlyList<string> Languages,
    bool IsDefault,
    bool NeedsConsent,
    string? PolicyUrl);
