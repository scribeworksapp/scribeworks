namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>One transcript line (C2, K2). Index is stable; lines are read in order of StartMs then Index. SpeakerId is the effective speaker, or null.</summary>
public record SegmentView(int Index, int StartMs, int EndMs, string TimeLabel, string Text, Guid? SpeakerId);
