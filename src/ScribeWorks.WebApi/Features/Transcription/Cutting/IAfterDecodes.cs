namespace ScribeWorks.WebApi.Features.Transcription.Cutting;

// Makes the after-decode rules for one file.
public interface IAfterDecodes
{
    IAfterDecode Create(Action<SegmentLine> onLine);
}
