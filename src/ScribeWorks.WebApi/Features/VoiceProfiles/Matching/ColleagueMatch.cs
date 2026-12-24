namespace ScribeWorks.WebApi.Features.VoiceProfiles.Matching;

// A colleague who won a speaker, by the speaker's Number, with the cosine to store for it.
public record ColleagueMatch(Guid UserId, string Name, int Number, double Score);
