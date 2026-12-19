namespace ScribeWorks.WebApi.Features.VoiceProfiles.Matching;

// The owner's decision and the colleagues who won a speaker. At most one speaker per colleague and one colleague per speaker.
public record SharedDecision(OwnerDecision Owner, IReadOnlyList<ColleagueMatch> Colleagues);
