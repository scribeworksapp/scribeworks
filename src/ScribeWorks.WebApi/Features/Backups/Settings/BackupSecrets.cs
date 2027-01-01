using System.Security.Cryptography;
using Agoda.IoC.Core;
using Microsoft.AspNetCore.DataProtection;

namespace ScribeWorks.WebApi.Features.Backups.Settings;

// Seals the passphrase and the secret key with the app's Data Protection keys (K3).
[RegisterSingleton]
public sealed class BackupSecrets(IDataProtectionProvider protection)
{
    public const string PURPOSE = "ScribeWorks.Backups.v1";

    private readonly IDataProtector _protector = protection.CreateProtector(PURPOSE);

    public string Seal(string value) => _protector.Protect(value);

    // Null when there is nothing sealed, or when this server's keys can't open it.
    public string? Open(string? sealedValue)
    {
        if (sealedValue == null)
        {
            return null;
        }
        try
        {
            return _protector.Unprotect(sealedValue);
        }
        catch (CryptographicException)
        {
            return null;
        }
    }
}
