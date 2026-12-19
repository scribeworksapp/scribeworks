namespace ScribeWorks.WebApi.Features.Transcription.Engine;

// The model can't be opened: its files are missing, the engine can't load it, or no stand-in or provider answers for it.
public sealed class SpeechModelUnavailableException(string message) : Exception(message)
{
}
