namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Journey;

public sealed record Member(string Email, HttpClient Client, Guid Id, string Name);
