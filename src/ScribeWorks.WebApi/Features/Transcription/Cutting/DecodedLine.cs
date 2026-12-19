namespace ScribeWorks.WebApi.Features.Transcription.Cutting;

// A line as decoded, with the level of the phrase it came from, for the rules that drop noise lines and join short ones.
public sealed record DecodedLine(SegmentLine Line, double? LevelDb);
