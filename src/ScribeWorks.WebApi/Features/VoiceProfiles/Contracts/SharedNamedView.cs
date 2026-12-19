namespace ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

/// <summary>
/// Where the person has been named in a colleague's recording (W7): a count line, a detail line, the label of the tick that removes
/// the names, and at most 10 of the recordings they can open, newest first. Null on the page when the count is 0.
/// </summary>
public record SharedNamedView(string Label, string DetailLabel, string RemoveLabel, IReadOnlyList<SharedNamedRecording> Recordings);
