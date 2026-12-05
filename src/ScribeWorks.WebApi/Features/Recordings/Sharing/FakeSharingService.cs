using System.Collections.Concurrent;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Recordings.Sharing.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Recordings.Sharing;

#pragma warning disable S1135
// TODO: replace the placeholder: a sharing service backed by the database (RecordingShare rows and the recording's link scope).
// This one keeps state in memory per recording id, so a share is lost on restart and nobody but the owner sees it. It has the
// final routes and status codes.
#pragma warning restore S1135
[RegisterSingleton(For = typeof(ISharingService))]
public class FakeSharingService(IServiceScopeFactory scopes, TimeProvider clock) : ISharingService
{
    private readonly ConcurrentDictionary<Guid, State> _states = new();

    public async Task<SharingView> GetAsync(Guid recordingId, string baseUrl)
    {
        await RequireOwnerAsync(recordingId);
        return ViewOf(recordingId, baseUrl);
    }

    public async Task<SharingView> AddPeopleAsync(Guid recordingId, IReadOnlyList<Guid> userIds, string baseUrl)
    {
        await RequireOwnerAsync(recordingId);
        var people = await ShareableAsync(userIds);
        if (userIds.Any(id => !people.ContainsKey(id)))
        {
            throw new BadRequestException("invalid_person");
        }

        var state = StateOf(recordingId);
        lock (state)
        {
            foreach (var id in userIds.Where(id => !state.People.ContainsKey(id)))
            {
                state.People[id] = new Share(people[id], clock.GetUtcNow());
            }
        }
        return ViewOf(recordingId, baseUrl);
    }

    public async Task<SharingView> RemovePersonAsync(Guid recordingId, Guid userId, string baseUrl)
    {
        await RequireOwnerAsync(recordingId);
        var state = StateOf(recordingId);
        lock (state)
        {
            state.People.Remove(userId);
        }
        return ViewOf(recordingId, baseUrl);
    }

    public async Task<SharingView> SetLinkScopeAsync(Guid recordingId, string scope, string baseUrl)
    {
        await RequireOwnerAsync(recordingId);
        var parsed = scope switch
        {
            "people" => LinkScope.People,
            "server" => LinkScope.Server,
            "public" => throw new BadRequestException("public_links_off"),
            _ => throw new BadRequestException("bad_scope"),
        };
        StateOf(recordingId).Scope = parsed;
        return ViewOf(recordingId, baseUrl);
    }

    public async Task<SharingView> StopAsync(Guid recordingId, string baseUrl)
    {
        await RequireOwnerAsync(recordingId);
        _states.TryRemove(recordingId, out _);
        return ViewOf(recordingId, baseUrl);
    }

    private State StateOf(Guid recordingId) => _states.GetOrAdd(recordingId, _ => new State());

    private SharingView ViewOf(Guid recordingId, string baseUrl)
    {
        var state = StateOf(recordingId);
        var now = clock.GetUtcNow();
        Share[] shares;
        lock (state)
        {
            shares = [.. state.People.Values.OrderBy(s => s.AddedAt)];
        }

        var people = shares
            .Select(s => new SharedPersonView(s.Person.UserId, s.Person.Name, s.Person.Email, s.Person.PhotoUrl, "view", SharingLabels.Added(s.AddedAt, now), null))
            .ToList();
        return new SharingView(state.Scope == LinkScope.Server ? "server" : "people", false, $"{baseUrl}/recordings/{recordingId}", people);
    }

    private async Task RequireOwnerAsync(Guid recordingId)
    {
        using var scope = scopes.CreateScope();
        var userId = scope.ServiceProvider.GetRequiredService<ICurrentUser>().Id ?? throw new InvalidOperationException("Sharing is always reached by a signed-in person.");
        var owned = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Recordings.AsNoTracking()
            .AnyAsync(r => r.Id == recordingId && r.UserId == userId && r.DeletedAt == null);
        if (!owned)
        {
            throw new NotFoundException("not_found");
        }
    }

    private async Task<IReadOnlyDictionary<Guid, PersonMatch>> ShareableAsync(IReadOnlyList<Guid> ids)
    {
        using var scope = scopes.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<IPeopleDirectory>().ShareableAsync(ids);
    }

    private sealed class State
    {
        public LinkScope Scope { get; set; } = LinkScope.People;

        public readonly Dictionary<Guid, Share> People = [];
    }

    private sealed record Share(PersonMatch Person, DateTimeOffset AddedAt);
}
