using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Admin;

// Removes everything voice-related for one person at once.
public interface IVoiceErasure
{
    Task ForgetUserAsync(Guid userId);
}

#pragma warning disable S1135 // the plan asks for a plain TODO on every stub
// TODO: hard-delete the person's profile, pending parts and phone copies, and write the RemovedWithAccount event when a row went.
#pragma warning restore S1135
[RegisterPerRequest(For = typeof(IVoiceErasure))]
public sealed class VoiceErasure : IVoiceErasure
{
    public Task ForgetUserAsync(Guid userId) => Task.CompletedTask;
}
