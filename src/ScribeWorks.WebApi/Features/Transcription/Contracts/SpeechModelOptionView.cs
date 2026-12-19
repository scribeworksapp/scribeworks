using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Transcription.Contracts;

/// <summary>One speech model the phone may offer (K6). Ref is the K2 string; Where is "server" for a local model and "cloud" for a hosted one.
/// PassesOn is true when the provider sends the audio on to the company that runs the model, so the consent text can say so.</summary>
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
    string? PolicyUrl,
    bool PassesOn);
