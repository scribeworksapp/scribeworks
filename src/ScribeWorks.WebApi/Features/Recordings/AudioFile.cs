namespace ScribeWorks.WebApi.Features.Recordings;

// A recording's audio opened for streaming. DownloadName is set only when the person asked to download it.
public record AudioFile(BlobContent Content, string ContentType, string? DownloadName);