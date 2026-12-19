using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.DeviceSessions;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Tags;
using ScribeWorks.WebApi.Features.Webhooks.Data;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// Writes the JSON a receiver gets (contract H6). The recording is read when the body is built, so a body is as fresh as its
// try; a recording.deleted body is built from the row that was soft-deleted.
[RegisterPerRequest(For = typeof(IPayloadBuilder))]
public sealed class PayloadBuilder(AppDbContext db, IFetchLinks links, IRecordingTags recordingTags, IConfiguration configuration) : IPayloadBuilder
{
    public async Task<string> BuildAsync(RecordingEvent e, Webhook webhook)
    {
        var recording = await db.Recordings.AsNoTracking().SingleOrDefaultAsync(r => r.Id == e.RecordingId)
            ?? throw new InvalidOperationException($"Recording {e.RecordingId} is gone, so event {e.Id} has no body.");
        var owner = await NameOfAsync(e.OwnerId);
        var actor = e.ActorId is { } actorId ? await NameOfAsync(actorId) : null;
        var text = webhook.IncludeText ? await TextOfAsync(recording.Id) : null;

        // C10: the names are read now, like the title, and only for summary.ready, whatever the webhook's scope.
        var tags = e.Type == EventTypes.SUMMARY_READY ? [.. (await recordingTags.ForAsync([recording.Id]))[recording.Id].Select(t => t.Name)] : (IReadOnlyList<string>?)null;
        var input = new PayloadInput(
            e.Type,
            e.Id,
            e.OccurredAt,
            webhook.Id,
            webhook.Scope,
            recording,
            e.OwnerId,
            owner,
            recording.Id,
            PublicUrl,
            links.Issue(FetchLinks.TRANSCRIPT, recording.Id),
            links.Issue(FetchLinks.AUDIO, recording.Id),
            text,
            e.ActorId,
            actor,
            IsTest: false,
            e.Data,
            tags);
        return PayloadParts.Write(PayloadBodies.Of(input), pretty: false);
    }

    public string Sample(string type, bool includeText)
        => PayloadParts.Write(PayloadBodies.Of(PayloadSamples.Sample(type, includeText, PublicUrl)), pretty: true);

    public string Test(string type, Webhook webhook)
    {
        var body = PayloadBodies.Of(PayloadSamples.Test(type, webhook, PublicUrl));
        body["test"] = true;
        return PayloadParts.Write(body, pretty: false);
    }

    // Links need an address a receiver can reach, so the admin sets SCRIBEWORKS_PUBLIC_URL. A body is built in the
    // background with no request to take an address from; unset, links are written as paths.
    private string PublicUrl => (configuration[DeviceSignIn.PUBLIC_URL_SETTING] ?? "").TrimEnd('/');

    private async Task<string> NameOfAsync(Guid userId)
        => await db.Users.AsNoTracking().Where(u => u.Id == userId).Select(u => u.Name).SingleAsync();

    private async Task<string> TextOfAsync(Guid recordingId)
        => PayloadParts.TextOf(await db.RecordingSegments.AsNoTracking().Where(s => s.RecordingId == recordingId).OrderBy(s => s.Index).ToListAsync());
}
