namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>A transcript segment as the web shows it.</summary>
public record SegmentView(int StartMs, string TimeLabel, string Text);
