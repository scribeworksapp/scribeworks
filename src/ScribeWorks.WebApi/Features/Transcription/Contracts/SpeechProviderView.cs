namespace ScribeWorks.WebApi.Features.Transcription.Contracts;

/// <summary>A provider from Settings › AI the admin can add a hosted speech model from (K7, W5).</summary>
public record SpeechProviderView(Guid Id, string Name, string KindLabel, string Host);
