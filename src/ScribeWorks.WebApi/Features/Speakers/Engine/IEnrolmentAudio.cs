namespace ScribeWorks.WebApi.Features.Speakers.Engine;

// Decodes an uploaded enrolment part to 16 kHz mono samples. The audio is never kept: whatever file the decoder needs is deleted
// before this returns.
public interface IEnrolmentAudio
{
    // The content type is matched on its media type; parameters such as codecs are ignored.
    Task<float[]> ReadAsync(Stream body, string contentType, CancellationToken ct);
}
