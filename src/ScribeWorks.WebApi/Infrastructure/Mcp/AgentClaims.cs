namespace ScribeWorks.WebApi.Infrastructure.Mcp;

// The claim types the agent bearer adds to the person's own claims (ScribeWorksClaims), so a tool sees the agent as well.
public static class AgentClaims
{
    public const string CONNECTION_ID = "agent_connection_id";

    public const string CLIENT_NAME = "agent_client_name";

    // The granted scope, space separated: "read" or "read rename".
    public const string SCOPE = "agent_scope";
}
