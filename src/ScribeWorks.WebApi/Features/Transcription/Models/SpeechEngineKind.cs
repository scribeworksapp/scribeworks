namespace ScribeWorks.WebApi.Features.Transcription.Models;

// Which sherpa-onnx recogniser a local speech model needs.
public enum SpeechEngineKind
{
    Whisper,
    CohereTranscribe,
    Transducer,
}
