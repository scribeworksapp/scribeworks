using System.Security.Cryptography;
using Agoda.IoC.Core;
using Microsoft.AspNetCore.DataProtection;
using ScribeWorks.WebApi.Features.Webhooks.Data;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// Makes, rotates and reads signing secrets (contract H7). Secrets are kept sealed with Data Protection, never in the clear.
// New and Rotate set the fields on the entity and return the new secret once; the caller saves.
public interface IWebhookSecrets
{
    string New(Webhook webhook);

    string Rotate(Webhook webhook, bool keepOld);

    IReadOnlyList<byte[]> KeysOf(Webhook webhook);
}

[RegisterSingleton(For = typeof(IWebhookSecrets))]
public sealed class WebhookSecrets(IDataProtectionProvider protection, TimeProvider clock) : IWebhookSecrets
{
    public const string PREFIX = "whsec_";

    private const int SECRET_BYTES = 24;

    private const int HINT_LENGTH = 4;

    private static readonly TimeSpan OLD_SECRET_LIFETIME = TimeSpan.FromHours(24);

    private IDataProtector Protector => protection.CreateProtector(Webhook.SECRET_PURPOSE);

    public string New(Webhook webhook)
    {
        var secret = PREFIX + Convert.ToBase64String(RandomNumberGenerator.GetBytes(SECRET_BYTES));
        webhook.SecretProtected = Protector.Protect(secret);
        webhook.SecretHint = secret[^HINT_LENGTH..];
        return secret;
    }

    public string Rotate(Webhook webhook, bool keepOld)
    {
        var current = webhook.SecretProtected;
        var secret = New(webhook);
        webhook.OldSecretProtected = keepOld ? current : null;
        webhook.OldSecretUntil = keepOld ? clock.GetUtcNow() + OLD_SECRET_LIFETIME : null;
        return secret;
    }

    public IReadOnlyList<byte[]> KeysOf(Webhook webhook)
    {
        var keys = new List<byte[]> { KeyOf(webhook.SecretProtected) };
        if (webhook.OldSecretProtected != null && webhook.OldSecretUntil > clock.GetUtcNow())
        {
            keys.Add(KeyOf(webhook.OldSecretProtected));
        }
        return keys;
    }

    private byte[] KeyOf(string protectedSecret) => Convert.FromBase64String(Protector.Unprotect(protectedSecret)[PREFIX.Length..]);
}
