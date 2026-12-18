namespace ScribeWorks.WebApi.Features.Transcription.Admin.Cloud;

// One speech model a provider lists, cleaned up. PriceLabel is per hour of audio, null when the provider gave no usable price.
// Hosts are the companies a router passes the audio to, when it says.
public sealed record ListedSpeechModel(string Id, string Label, string? PriceLabel, IReadOnlyList<string> Hosts);
