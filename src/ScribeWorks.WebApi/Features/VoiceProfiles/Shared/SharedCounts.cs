namespace ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

// Profiles and People count approved accounts only. Signed counts those whose signature stands (everyone or paused).
public sealed record SharedCounts(int Profiles, int Signed, int People);
