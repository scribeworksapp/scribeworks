namespace ScribeWorks.WebApi.Features.Speakers.Contracts;

/// <summary>One short clip where only this speaker talks (K2): a single segment of 3 to 15 seconds.</summary>
public record SpeakerSample(int StartMs, int EndMs, string Text);
