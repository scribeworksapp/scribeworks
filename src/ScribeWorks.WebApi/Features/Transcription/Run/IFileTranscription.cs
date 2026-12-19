using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Features.Transcription.Run;

// Decodes an audio file, cuts it into phrases, transcribes each and applies the line rules. Progress is a percent from 0 to 100.
// Throws TranscriptionFailedException when the run fails and SpeechModelUnavailableException when the model can't be opened.
public interface IFileTranscription
{
    Task<FileTranscript> RunAsync(string audioPath, SpeechModelRef model, IReadOnlyList<LanguageSpanInput>? languages, IProgress<int> progress, CancellationToken cancellationToken);
}
