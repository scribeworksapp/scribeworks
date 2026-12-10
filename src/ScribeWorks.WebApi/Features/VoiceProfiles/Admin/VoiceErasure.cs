using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Admin;

// Removes everything voice-related for one person at once.
public interface IVoiceErasure
{
    Task ForgetUserAsync(Guid userId);
}

// Stub: hard-delete the person's profile, pending parts and phone copies, and write the RemovedWithAccount event when a row went.
[RegisterPerRequest(For = typeof(IVoiceErasure))]
public sealed class VoiceErasure : IVoiceErasure
{
    public Task ForgetUserAsync(Guid userId) => Task.CompletedTask;
}
