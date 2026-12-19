using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Transcription.Models;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Recordings;

// A create that asks the server to transcribe carries no lines and no speakers.
public static class ServerTranscriptionRules
{
    private const string SERVER = "server";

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

        if (request.TranscribeOn.Where != SERVER)
        {
            throw new BadRequestException("A recording can only be transcribed on the server.", "transcribeOn.where");
        }

        if (!SpeechModelRef.TryParse(request.TranscribeOn.Model, out _))
        {
            throw new BadRequestException("The model is not a speech model reference.", "transcribeOn.model");
        }
    }
}
