using System.Security.Cryptography;
using System.Text;
using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// Signs a delivery the Standard Webhooks way (contract H6): "v1," + base64(HMAC-SHA256(key, "{id}.{timestamp}.{body}")). With
// two keys (a secret that was just rotated) the header holds two signatures, the new one first, separated by a space.
public interface IWebhookSigner
{
    string Sign(string deliveryId, long timestamp, string body, IReadOnlyList<byte[]> keys);
}

[RegisterSingleton(For = typeof(IWebhookSigner))]
public sealed class WebhookSigner : IWebhookSigner
{
    public string Sign(string deliveryId, long timestamp, string body, IReadOnlyList<byte[]> keys)
    {
        var signed = Encoding.UTF8.GetBytes($"{deliveryId}.{timestamp}.{body}");
        return string.Join(' ', keys.Select(key => "v1," + Convert.ToBase64String(HMACSHA256.HashData(key, signed))));
    }
}
