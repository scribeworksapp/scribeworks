using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.DeviceSessions;
using ScribeWorks.WebApi.Features.DeviceSessions.Data;
using ScribeWorks.WebApi.Features.DeviceSessions.Views;

namespace ScribeWorks.WebApi.Tests.DeviceSessions;

// Returns a fixed sign-in code from MintCodeAsync so golden openAppUrl strings stay stable in tests.
internal sealed class FixedMintCodeDeviceSessions(IDeviceSessions inner, AppDbContext db, TimeProvider clock, string code) : IDeviceSessions
{
    public Task<(DeviceSession Session, string Secret)> CreateAsync(Guid userId, string deviceName) => inner.CreateAsync(userId, deviceName);

    public Task<DeviceSession?> FindBySecretAsync(string secret) => inner.FindBySecretAsync(secret);

    public Task<DeviceSession?> FindAsync(Guid sessionId) => inner.FindAsync(sessionId);

    public Task TouchAsync(DeviceSession session) => inner.TouchAsync(session);

    public bool IsLive(DeviceSession session) => inner.IsLive(session);

    public Task<bool> EndAsync(Guid sessionId, DeviceSessionEndReason reason) => inner.EndAsync(sessionId, reason);

    public Task<IReadOnlyList<DeviceRow>> ListRowsAsync(Guid userId, Guid? currentSessionId = null) => inner.ListRowsAsync(userId, currentSessionId);

    public Task<IReadOnlyList<PhoneRow>> ListPhonesAsync(Guid userId, Guid? currentSessionId = null) => inner.ListPhonesAsync(userId, currentSessionId);

    public async Task<string> MintCodeAsync(Guid userId, string deviceName, string challenge)
    {
        db.DeviceSignInCodes.Add(new DeviceSignInCode
        {
            CodeHash = DeviceSecrets.Hash(code),
            UserId = userId,
            DeviceName = deviceName,
            Challenge = challenge,
            CreatedAt = clock.GetUtcNow(),
        });
        await db.SaveChangesAsync();
        return code;
    }

    public Task<(Guid UserId, string DeviceName)?> RedeemCodeAsync(string code, string verifier) => inner.RedeemCodeAsync(code, verifier);
}