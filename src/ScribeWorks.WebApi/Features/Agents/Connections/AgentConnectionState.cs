namespace ScribeWorks.WebApi.Features.Agents.Connections;

// Active until the refresh token runs out, then Expired (S13: "Sign-in expired"). A revoked connection is not listed.
public enum AgentConnectionState
{
    Active,
    Expired,
}
