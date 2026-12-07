namespace ScribeWorks.WebApi.Tests.Agents.Gateway;

// Test-only switch for GatewayInsertCollisionInterceptor. Off unless a collision test enables it.
public sealed class GatewayInsertCollisionHarness
{
    public GatewayInsertCollisionMode Mode { get; set; } = GatewayInsertCollisionMode.Off;

    public DateTimeOffset? CompetitorConnectedAt { get; set; }

    public int GatewayConnectionSaveAttempts { get; set; }

    public Guid? CompetingUserId { get; set; }

    public void Reset()
    {
        Mode = GatewayInsertCollisionMode.Off;
        CompetitorConnectedAt = null;
        GatewayConnectionSaveAttempts = 0;
        CompetingUserId = null;
    }
}

public enum GatewayInsertCollisionMode
{
    Off,
    CompeteWithLiveRow,
    CompeteThenRevoke,
    AlwaysCompeteAndRevoke,
    CompeteOAuthClientInsert,
    FailGatewayConnectionSave,
    FailGatewayOAuthClientSave,
    SpuriousUniqueViolationOnConnectionSave,
    SpuriousUniqueViolationOnOAuthClientSave,
    CompeteRevokeUntilLastSaveThenLive,
    FinalAttemptRevokedWithLiveSuccessor,
    CompeteWithOtherUsersRowAtSameId,
}