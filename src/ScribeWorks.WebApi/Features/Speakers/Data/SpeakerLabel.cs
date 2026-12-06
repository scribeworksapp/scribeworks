namespace ScribeWorks.WebApi.Features.Speakers.Data;

public static class SpeakerLabel
{
    public static string Of(Speaker speaker) => string.IsNullOrWhiteSpace(speaker.Name) ? $"Speaker {speaker.Number}" : speaker.Name;
}
