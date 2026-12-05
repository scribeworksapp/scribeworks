using System.Security.Cryptography;

namespace ScribeWorks.WebApi.Features.Webhooks.Data;

// Ids for webhooks ("wh_" + 6 base62 characters) and deliveries ("msg_" + 16), from a cryptographic random source.
public static class WebhookIds
{
    private const string BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

    public static string NewWebhook() => "wh_" + Random(6);

    public static string NewDelivery() => "msg_" + Random(16);

    private static string Random(int length) => RandomNumberGenerator.GetString(BASE62, length);
}
