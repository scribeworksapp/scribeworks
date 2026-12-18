namespace ScribeWorks.WebApi.Features.Transcription.Cutting;

// Cuts a stream of 16 kHz samples into phrases (D5, D25). Push samples as they are decoded; Flush ends the last phrase.
public interface IPhraseSegmenter
{
    void Push(ReadOnlySpan<float> samples16k);

    void Flush();
}

// Makes a segmenter for one file. fromMs is where the first sample sits in the recording.
public interface IPhraseSegmenters
{
    IPhraseSegmenter Create(int fromMs, Action<Phrase> onPhrase);
}
