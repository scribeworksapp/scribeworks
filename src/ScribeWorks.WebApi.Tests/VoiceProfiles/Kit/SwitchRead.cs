namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Kit;

// The server-wide voice settings as stored.
public sealed record SwitchRead(bool Enabled, int Months, string? PolicyUrl);
