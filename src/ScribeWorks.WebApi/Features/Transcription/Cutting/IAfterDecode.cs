namespace ScribeWorks.WebApi.Features.Transcription.Cutting;

// The line rules that run after decoding: dropping noise lines and joining short ones. Lines come out in order; Flush emits the last.
public interface IAfterDecode
{
    void Push(DecodedLine line);

    void Flush();
}

// Makes the after-decode rules for one file.
public interface IAfterDecodes
{
    IAfterDecode Create(Action<SegmentLine> onLine);
}
