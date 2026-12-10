using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Live;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Admin;

// Tells people their account changed after their voice profile went, so their phones sync and drop the print. A person with no
// open connection simply misses it. A failed send is logged and never fails the change that was already saved.
[RegisterPerRequest]
public sealed partial class VoiceAccountNotice(ILiveEvents live, ILogger<VoiceAccountNotice> logger)
{
    public async Task TellAsync(IEnumerable<Guid> userIds, CancellationToken cancellationToken = default)
    {
        foreach (var userId in userIds.Distinct())
        {
            try
            {
                await live.ToPersonAsync(userId, new AccountChanged(), cancellationToken);
            }
            catch (Exception exception) when (!cancellationToken.IsCancellationRequested)
            {
                LogSendFailed(exception);
            }
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not tell a person their voice profile went")]
    private partial void LogSendFailed(Exception exception);
}
