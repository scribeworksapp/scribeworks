using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Transcription.Engine;
using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Features.Transcription.Run;

// Stand-in: no file can be transcribed yet.
// TODO: the decode, cut, transcribe and line-rules loop replaces this.
[RegisterSingleton(For = typeof(IFileTranscription))]
public sealed class FileTranscription : IFileTranscription
{
    public Task<FileTranscript> RunAsync(string audioPath, SpeechModelRef model, IReadOnlyList<LanguageSpanInput>? languages, IProgress<int> progress, CancellationToken cancellationToken)
        => throw new SpeechModelUnavailableException($"This server can't transcribe with {model} yet.");
}
