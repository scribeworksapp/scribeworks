namespace ScribeWorks.WebApi.Features.Recordings;

// A recording's audio on disk, ready to stream. DownloadName is set only when the person asked to download it.
public record AudioFile(string Path, string ContentType, string? DownloadName);
