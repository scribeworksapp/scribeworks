namespace ScribeWorks.WebApi.Features.Transcription.Cutting;

// One stretch of speech cut from the recording: its times in the recording and its 16 kHz mono samples.
public sealed record Phrase(int StartMs, int EndMs, float[] Samples);
