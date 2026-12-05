using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Options;

namespace ScribeWorks.WebApi.Features.Live;

// How the rest of the app tells open screens that something changed (contract L1). Callers raise events after their
// change is saved; a person with no open connection simply misses it, and their screens read fresh on the next load.
public interface ILiveEvents
{
    Task ToPersonAsync(Guid userId, LiveEvent e, CancellationToken ct = default);

    Task ToAdminsAsync(LiveEvent e, CancellationToken ct = default);
}

// The only class that touches IHubContext<LiveHub> (an architecture test holds the line). Each event is serialised as the
// LiveEvent base type with the MVC JSON options, so "type" is always written and a hub frame reads exactly like the API.
[RegisterSingleton(For = typeof(ILiveEvents))]
public sealed class LiveEvents(IHubContext<LiveHub> hub, IOptions<JsonOptions> json) : ILiveEvents
{
    public Task ToPersonAsync(Guid userId, LiveEvent e, CancellationToken ct = default)
        => SendAsync(LiveHub.PersonGroup(userId), e, ct);

    public Task ToAdminsAsync(LiveEvent e, CancellationToken ct = default)
        => SendAsync(LiveHub.ADMINS_GROUP, e, ct);

    private Task SendAsync(string group, LiveEvent e, CancellationToken ct)
        => hub.Clients.Group(group).SendAsync(LiveHub.EVENT_METHOD, JsonSerializer.SerializeToElement(e, json.Value.JsonSerializerOptions), ct);
}
