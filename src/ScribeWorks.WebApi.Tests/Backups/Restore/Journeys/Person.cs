namespace ScribeWorks.WebApi.Tests.Backups.Restore.Journeys;

// What one person put on the server before it was lost. Cookie is the session cookie their browser holds, and AgentToken
// the access token their connected agent holds.
internal sealed record Person(
    string Cookie,
    string AgentToken,
    Guid FirstId,
    byte[] FirstAudio,
    Guid SecondId,
    byte[] SecondAudio,
    Guid ProviderId);
