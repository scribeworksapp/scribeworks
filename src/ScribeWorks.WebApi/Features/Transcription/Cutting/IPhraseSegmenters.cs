namespace ScribeWorks.WebApi.Features.Transcription.Cutting;

// Makes a segmenter for one file. fromMs is where the first sample sits in the recording.
public interface IPhraseSegmenters
{
    IPhraseSegmenter Create(int fromMs, Action<Phrase> onPhrase);
}
