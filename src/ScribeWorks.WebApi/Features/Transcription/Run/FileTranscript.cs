using ScribeWorks.WebApi.Features.Transcription.Cutting;
using ScribeWorks.WebApi.Features.Transcription.Engine;

namespace ScribeWorks.WebApi.Features.Transcription.Run;

// The result of transcribing one file.
public sealed record FileTranscript(IReadOnlyList<SegmentLine> Lines, string Language, string EngineLabel, SpeechUsage Usage, long TranscribingMs);
