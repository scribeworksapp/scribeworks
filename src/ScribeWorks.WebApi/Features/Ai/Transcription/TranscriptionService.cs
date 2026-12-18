using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Ai.Transcription;

// The server's own speech-to-text for phones that ask for it. It holds no audio: the clip goes to the Transcription task's
// model and the text comes back. Every call is recorded as usage under the person who made it, with no text and no audio.
[RegisterPerRequest(For = typeof(ITranscriptionService))]
public sealed class TranscriptionService(ILlmRouter router, IRoutedTranscription transcription, ICurrentUser user) : ITranscriptionService
{
    public async Task<TranscriptionView> TranscribeAsync(ReadOnlyMemory<byte> wav, string? language, CancellationToken cancellationToken)
    {
        var route = await router.RouteAsync(LlmTask.Transcription, null, cancellationToken) ?? throw new ConflictException("transcription_not_set_up");
        var run = new LlmRun(Guid.NewGuid(), null, LlmTask.Transcription, LlmCallKind.Run, user.Id);
        try
        {
            var heard = (await transcription.TranscribeAsync(route, run, wav, language, cancellationToken)).Transcript;
            return new TranscriptionView(heard.Text, heard.Language);
        }
        catch (LlmFailureException failure)
        {
            throw failure.Failure.Kind switch
            {
                LlmFailureKind.RateLimited => new TooManyRequestsException("provider_busy"),
                LlmFailureKind.Unreachable or LlmFailureKind.TimedOut => new BadGatewayException("provider_unreachable"),
                LlmFailureKind.Unauthorized => new BadGatewayException("provider_key"),
                LlmFailureKind.NoCredit => new BadGatewayException("provider_credit"),
                LlmFailureKind.ServerError => new BadGatewayException("provider_error"),
                _ => new BadGatewayException("provider_refused"),
            };
        }
    }
}
