namespace ScribeWorks.WebApi.Features.Speakers.Engine;

/// <summary>A failure a person should read: UserMessage is shown on the recording as it is.</summary>
public sealed class DiarizationException(string userMessage) : Exception(userMessage)
{
    public string UserMessage { get; } = userMessage;
}
