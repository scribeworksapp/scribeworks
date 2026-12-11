using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Matching;

// What matching decided: which speaker (by the number the voices are keyed by), how sure, and the owner's score for it.
public record OwnerDecision(int? Number, VoiceMatch Kind, double? Score);
