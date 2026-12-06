namespace ScribeWorks.WebApi.Features.Agents.Tools;

// A line of get_transcript: At is m:ss (h:mm:ss from an hour) and Url is the recording's link plus ?t=<whole seconds>.
public sealed record TranscriptLine(long StartMs, string At, string Text, string Url);
