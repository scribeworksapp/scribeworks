namespace ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

/// <summary>The caller's profile as the page shows it: every line is formatted on the server.</summary>
public record VoiceProfileSummary(string MadeLabel, string HowLabel, string ExpiresLabel, string ConsentLabel);
