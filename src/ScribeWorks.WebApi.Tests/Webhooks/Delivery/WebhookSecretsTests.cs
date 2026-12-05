using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Time.Testing;
using ScribeWorks.WebApi.Features.Webhooks.Data;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;

namespace ScribeWorks.WebApi.Tests.Webhooks.Delivery;

[TestFixture]
public class WebhookSecretsTests
{
    private readonly FakeTimeProvider _clock = new(new DateTimeOffset(2026, 12, 5, 10, 0, 0, TimeSpan.Zero));
    private WebhookSecrets _secrets = null!;

    [SetUp]
    public void CreateSecrets() => _secrets = new WebhookSecrets(new EphemeralDataProtectionProvider(), _clock);

    [Test]
    public void Secrets_WhenRotatedKeepingOld_ShouldSignWithBothFor24Hours()
    {
        var webhook = NewWebhook();
        var first = _secrets.New(webhook);

        var second = _secrets.Rotate(webhook, keepOld: true);

        second.ShouldNotBe(first);
        webhook.OldSecretUntil.ShouldBe(_clock.GetUtcNow().AddHours(24));
        _secrets.KeysOf(webhook).ShouldBe([KeyOf(second), KeyOf(first)], ignoreOrder: false);
        _clock.Advance(TimeSpan.FromHours(24).Subtract(TimeSpan.FromSeconds(1)));
        _secrets.KeysOf(webhook).Count.ShouldBe(2);
        _clock.Advance(TimeSpan.FromSeconds(1));
        _secrets.KeysOf(webhook).ShouldBe([KeyOf(second)]);
    }

    [Test]
    public void Secrets_WhenRotatedWithoutKeeping_ShouldDropTheOldAtOnce()
    {
        var webhook = NewWebhook();
        _secrets.New(webhook);

        var second = _secrets.Rotate(webhook, keepOld: false);

        webhook.OldSecretProtected.ShouldBeNull();
        webhook.OldSecretUntil.ShouldBeNull();
        _secrets.KeysOf(webhook).ShouldBe([KeyOf(second)]);
    }

    [Test]
    public void Secrets_WhenStored_ShouldNotBeReadableInTheRow()
    {
        var webhook = NewWebhook();

        var secret = _secrets.New(webhook);

        secret.ShouldStartWith("whsec_");
        Convert.FromBase64String(secret["whsec_".Length..]).Length.ShouldBe(24);
        webhook.SecretProtected.ShouldNotContain(secret);
        webhook.SecretProtected.ShouldNotContain(secret["whsec_".Length..]);
        webhook.SecretHint.ShouldBe(secret[^4..]);
    }

    private static byte[] KeyOf(string secret) => Convert.FromBase64String(secret["whsec_".Length..]);

    private static Webhook NewWebhook() => new()
    {
        Id = "wh_abcdef",
        Name = "Test",
        Url = "https://receiver.example.test/hook",
        Events = "transcript.ready",
        SecretProtected = "",
        SecretHint = "",
    };
}
