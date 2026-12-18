namespace ScribeWorks.WebApi.Features.Transcription.Memory;

// How much memory this instance may use, for greying out models that need more (D11).
public interface IServerMemory
{
    // The limit in bytes, or null when it isn't known.
    long? LimitBytes();
}
