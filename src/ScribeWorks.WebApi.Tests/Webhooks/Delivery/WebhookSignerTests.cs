using ScribeWorks.WebApi.Features.Webhooks.Delivery;

namespace ScribeWorks.WebApi.Tests.Webhooks.Delivery;

[TestFixture]
public class WebhookSignerTests
{
    private readonly WebhookSigner _signer = new();

    [Test]
    public void Sign_WhenGivenTheSpecVector_ShouldMatch()
    {
        // The example in the Standard Webhooks specification (standardwebhooks.com).
        var key = Convert.FromBase64String("MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw");

        var signature = _signer.Sign("msg_p5jXN8AQM9LWM0D4loKWxJek", 1614265330, "{\"test\": 2432232314}", [key]);

        signature.ShouldBe("v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=");
    }

    [Test]
    public void Sign_WhenTwoKeys_ShouldGiveTwoSignaturesNewFirst()
    {
        var newKey = Convert.FromBase64String("MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw");
        var oldKey = Convert.FromBase64String("dGVzdC1zZWNyZXQtZm9yLXdlYmhvb2tz");

        var signature = _signer.Sign("msg_1", 1614265330, "{}", [newKey, oldKey]);

        var parts = signature.Split(' ');
        parts.Length.ShouldBe(2);
        parts[0].ShouldBe(_signer.Sign("msg_1", 1614265330, "{}", [newKey]));
        parts[1].ShouldBe(_signer.Sign("msg_1", 1614265330, "{}", [oldKey]));
        parts[0].ShouldNotBe(parts[1]);
    }
}
