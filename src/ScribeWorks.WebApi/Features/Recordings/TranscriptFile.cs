namespace ScribeWorks.WebApi.Features.Recordings;

// A transcript rendered in one format, ready to send as a download.
public record TranscriptFile(byte[] Content, string ContentType, string FileName);
