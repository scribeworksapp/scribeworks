using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.OAuth.Data;

namespace ScribeWorks.WebApi.Features.Agents.OAuth.Stores;

// The clients agents register through dynamic client registration, the only way a client comes to exist.
public interface IOAuthClients
{
    // Gives the client a new random client_id.
    Task<OAuthClient> RegisterAsync(ClientRegistration registration);

    // Null when no client has that id.
    Task<OAuthClient?> FindAsync(string clientId);
}

// One OAuthClientRow each. The redirect URIs are kept as a JSON array.
[RegisterPerRequest(For = typeof(IOAuthClients))]
public sealed class OAuthClients(AppDbContext db, TimeProvider clock) : IOAuthClients
{
    public async Task<OAuthClient> RegisterAsync(ClientRegistration registration)
    {
        var row = new OAuthClientRow
        {
            ClientId = OAuthSecrets.New(),
            ClientName = registration.ClientName,
            ClientUri = registration.ClientUri,
            RedirectUrisJson = JsonSerializer.Serialize(registration.RedirectUris),
            CreatedAt = clock.GetUtcNow(),
        };
        db.OAuthClients.Add(row);
        await db.SaveChangesAsync();
        return ToClient(row);
    }

    public async Task<OAuthClient?> FindAsync(string clientId)
    {
        var row = await db.OAuthClients.AsNoTracking().SingleOrDefaultAsync(c => c.ClientId == clientId);
        return row == null ? null : ToClient(row);
    }

    private static OAuthClient ToClient(OAuthClientRow row)
        => new(row.ClientId, row.ClientName, row.ClientUri, JsonSerializer.Deserialize<string[]>(row.RedirectUrisJson) ?? [], row.CreatedAt);
}
