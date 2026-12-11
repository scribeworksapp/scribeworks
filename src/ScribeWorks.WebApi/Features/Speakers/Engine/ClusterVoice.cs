namespace ScribeWorks.WebApi.Features.Speakers.Engine;

/// <summary>One speaker's voice for one run: an L2-normalised embedding and the milliseconds of speech it came from. Memory only, never stored.</summary>
public record ClusterVoice(float[] Print, int SpeechMs);
