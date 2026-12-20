namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Journey;

// One call and its reply as the person's client saw it, kept so a test can read everything the server ever said.
public sealed record Reply(string By, string Request, int Status, string Body);
