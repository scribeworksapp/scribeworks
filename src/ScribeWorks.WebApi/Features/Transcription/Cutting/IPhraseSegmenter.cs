namespace ScribeWorks.WebApi.Features.Transcription.Cutting;

// Cuts a stream of 16 kHz samples into phrases (D5, D25). Push samples as they are decoded; Flush ends the last phrase.
public interface IPhraseSegmenter
{
    void Push(ReadOnlySpan<float> samples16k);

    void Flush();
}
