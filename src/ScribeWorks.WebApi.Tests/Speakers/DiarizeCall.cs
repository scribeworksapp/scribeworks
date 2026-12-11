namespace ScribeWorks.WebApi.Tests.Speakers;

public record DiarizeCall(string AudioPath, int? ExpectedSpeakers, bool WantVoices = false);
