namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>One transcript line (C2, K2). Index is stable; lines are read in order of StartMs then Index. SpeakerId is the effective speaker, or null. LanguageTag is "TH" on a line not in the main language of a mixed recording (K6), else null.</summary>
public record SegmentView(int Index, int StartMs, int EndMs, string TimeLabel, string Text, Guid? SpeakerId, string? LanguageTag);
