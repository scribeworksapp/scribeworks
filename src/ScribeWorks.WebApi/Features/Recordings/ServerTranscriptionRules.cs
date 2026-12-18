using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Transcription.Models;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Recordings;

// K3: a create that asks the server to transcribe carries no lines and no speakers.
public static class ServerTranscriptionRules
{
    public static void Validate(CreateRecordingRequest request)
    {
        if (request.TranscribeOn == null)
        {
            return;
        }

        if (request.Segments.Count > 0)
        {
            throw new BadRequestException("A recording the server transcribes has no segments.", "segments");
        }

        if (request.Speakers != null)
        {
            throw new BadRequestException("A recording the server transcribes has no speakers.", "speakers");
        }

        if (!SpeechModelRef.TryParse(request.TranscribeOn.Model, out _))
        {
            throw new BadRequestException("The model is not a speech model reference.", "transcribeOn.model");
        }
    }
}
