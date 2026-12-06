namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>Who shared a recording: the owner's name and photo, as the viewer's list and page show them (C4).</summary>
public record SharedByView(string Name, string? PhotoUrl);
