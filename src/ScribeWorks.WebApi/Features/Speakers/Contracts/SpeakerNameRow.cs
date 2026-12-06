namespace ScribeWorks.WebApi.Features.Speakers.Contracts;

/// <summary>A name the caller has used on their own recordings (K3), with how often, e.g. "6 recordings".</summary>
public record SpeakerNameRow(string Name, string UsedLabel);
