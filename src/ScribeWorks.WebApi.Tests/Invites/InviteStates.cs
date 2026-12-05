using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Accounts.Invites;
using ScribeWorks.WebApi.Tests.Auth;

namespace ScribeWorks.WebApi.Tests.Invites;

// Puts an invite in the used state by calling IInviteService.MarkUsedAsync, the call sign-in makes. Accepting at sign-in is not
// built yet, so this is the only way to reach that state; it replaces itself with a real accept flow once that exists.
internal static class InviteStates
{
    public static async Task MarkUsedAsync(WebApplicationFactory<ApiMarker> factory, JsonNode link, Guid userId)
    {
        using var scope = factory.Services.CreateScope();
        var invites = scope.ServiceProvider.GetRequiredService<IInviteService>();
        var valid = await invites.FindValidAsync(InviteHelpers.TokenOf(link));
        await invites.MarkUsedAsync(valid.InviteId, userId);
    }

    // The id of the person this client is signed in as, from the People list.
    public static async Task<Guid> UserIdOfAsync(HttpClient adminClient)
        => Guid.Parse(
            (await adminClient.GetFromJsonAsync<JsonNode>("/api/admin/people"))!["people"]!.AsArray()
                .Single(p => p!["isYou"]!.GetValue<bool>())!["id"]!.GetValue<string>());
}
