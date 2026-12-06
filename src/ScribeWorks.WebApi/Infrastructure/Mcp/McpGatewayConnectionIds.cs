using System.Security.Cryptography;

namespace ScribeWorks.WebApi.Infrastructure.Mcp;

// Deterministic gateway connection ids so concurrent first calls race on one primary key instead of many live rows.
internal static class McpGatewayConnectionIds
{
    public static Guid ForUser(Guid userId, int revokedGatewayConnections)
    {
        Span<byte> data = stackalloc byte[20];
        userId.TryWriteBytes(data[..16]);
        data[16] = (byte)(revokedGatewayConnections >> 24);
        data[17] = (byte)(revokedGatewayConnections >> 16);
        data[18] = (byte)(revokedGatewayConnections >> 8);
        data[19] = (byte)revokedGatewayConnections;
        var hash = SHA256.HashData(data);
        return new Guid(hash[..16]);
    }
}