// The code on the "check a signature" page. People paste it, so a test runs the Node one.
export const NODE_EXAMPLE = `import crypto from "node:crypto";

// secret: the whole "whsec_…" string from Settings › Webhooks
export function verify(secret, headers, rawBody) {
  const id = headers["webhook-id"];
  const ts = headers["webhook-timestamp"];
  // reject anything older than 5 minutes
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;

  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = crypto
    .createHmac("sha256", key)
    .update(\`\${id}.\${ts}.\${rawBody}\`)
    .digest("base64");

  // two signatures while a secret is being rotated
  return headers["webhook-signature"].split(" ").some((part) => {
    const sig = Buffer.from(part.split(",")[1] ?? "");
    const want = Buffer.from(expected);
    return sig.length === want.length && crypto.timingSafeEqual(sig, want);
  });
}`;

export const PYTHON_EXAMPLE = `# Python, with the library
from standardwebhooks import Webhook

event = Webhook(secret).verify(raw_body, headers)  # raises if it's wrong or old`;

export const CSHARP_EXAMPLE = `using System.Security.Cryptography;
using System.Text;

public static class WebhookSignature
{
    // secret: the whole "whsec_…" string from Settings › Webhooks
    // headers: the request headers; rawBody: the body exactly as received, before any JSON parsing
    public static bool Verify(string secret, IDictionary<string, string> headers /* look names up case-insensitively */, string rawBody)
    {
        var id = headers["webhook-id"];
        var ts = headers["webhook-timestamp"];
        // reject anything older than 5 minutes
        if (!long.TryParse(ts, out var sent) || Math.Abs(DateTimeOffset.UtcNow.ToUnixTimeSeconds() - sent) > 300) return false;

        var key = Convert.FromBase64String(secret.StartsWith("whsec_") ? secret["whsec_".Length..] : secret);
        using var hmac = new HMACSHA256(key);
        var expected = Encoding.UTF8.GetBytes(
            Convert.ToBase64String(hmac.ComputeHash(Encoding.UTF8.GetBytes($"{id}.{ts}.{rawBody}"))));

        // two signatures while a secret is being rotated
        foreach (var part in headers["webhook-signature"].Split(' '))
        {
            var pieces = part.Split(',', 2);
            if (pieces.Length != 2) continue;
            var sig = Encoding.UTF8.GetBytes(pieces[1]);
            if (CryptographicOperations.FixedTimeEquals(sig, expected)) return true;
        }
        return false;
    }
}`;
