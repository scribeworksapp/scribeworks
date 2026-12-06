using System.Security.Claims;
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Agents.OAuth;

namespace ScribeWorks.WebApi.Infrastructure.Mcp;

// The agent making this /mcp request, from the agent bearer's claims. Tools also have ICurrentUser, whose Id is the same
// person, so IRecordingService scopes to the agent's person unchanged.
public interface ICurrentAgent
{
    Guid UserId { get; }

    Guid ConnectionId { get; }

    string ClientName { get; }

    // Whether the grant includes the rename scope.
    bool CanRename { get; }
}

// AG0009 asks for fields rather than the whole accessor, but the accessor is how a service reaches the request's principal.
#pragma warning disable AG0009
[RegisterPerRequest(For = typeof(ICurrentAgent))]
public sealed class CurrentAgent(IHttpContextAccessor http) : ICurrentAgent
{
    public Guid UserId => Guid.Parse(Claim(Identity.ScribeWorksClaims.USER_ID));

    public Guid ConnectionId => Guid.Parse(Claim(AgentClaims.CONNECTION_ID));

    public string ClientName => Claim(AgentClaims.CLIENT_NAME);

    public bool CanRename => Claim(AgentClaims.SCOPE).Split(' ').Contains(OAuthScopes.RENAME);

    private string Claim(string type)
        => http.HttpContext?.User.FindFirstValue(type) ?? throw new InvalidOperationException("This request is not an agent's.");
}
