namespace ScribeWorks.WebApi.Features.DeviceSessions.Data;

// A sign-in code the confirm page mints for the app, stored by its SHA-256 hex with the device name and the PKCE
// challenge. Single use: marked used on the first redeem whatever its outcome.
public class DeviceSignInCode
{
    public required string CodeHash { get; set; }

    public Guid UserId { get; set; }

    public required string DeviceName { get; set; }

    public required string Challenge { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset? UsedAt { get; set; }
}
