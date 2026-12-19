namespace ScribeWorks.WebApi.Features.Transcription.Models;

// One file of a local speech model: where it comes from and what it must be, byte for byte.
public sealed record ModelFile(string Name, string Url, long Bytes, string Sha256);
