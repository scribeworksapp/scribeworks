namespace ScribeWorks.WebApi.Tests.Agents.Gateway;

// Test-only switch for GatewayInsertCollisionInterceptor. Off unless a collision test enables it.
public sealed class GatewayInsertCollisionHarness
{
    public GatewayInsertCollisionMode Mode { get; set; } = GatewayInsertCollisionMode.Off;
}

public enum GatewayInsertCollisionMode
{
    Off,
    CompeteWithLiveRow,
    CompeteThenRevoke,
    AlwaysCompeteAndRevoke,
}