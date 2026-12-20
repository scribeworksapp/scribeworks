namespace ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

// A signed colleague's print, to compare a recording's speakers with. It never leaves the matching code: no log, reply or event holds it.
public sealed record SharedPrint(Guid UserId, string Name, string ModelSha, float[] Print);
