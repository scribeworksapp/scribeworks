using ScribeWorks.WebApi.Features.Webhooks;
using ScribeWorks.WebApi.Features.Webhooks.Data;

namespace ScribeWorks.WebApi.Tests.Webhooks;

// Pure helpers: the one place unit tests are allowed.
[TestFixture]
public class LabelsTests
{
    private static readonly DateTimeOffset Moment = new(2026, 12, 5, 10, 41, 7, TimeSpan.Zero);

    [Test]
    public void Status_WhenOffTurnedOffFailingOrActive_ShouldSayWhich()
    {
        Status().ShouldBe(("active", "Active"));
        Status(w => w.FailingSince = Moment).ShouldBe(("failing", "Failing"));
        Status(w => w.TurnedOffAt = Moment).ShouldBe(("turnedOff", "Turned off"));
        Status(w => w.Active = false).ShouldBe(("off", "Off"));
    }

    [Test]
    public void Status_WhenSeveralApply_ShouldPickOffThenTurnedOffThenFailing()
    {
        Status(w => w.Active = false, w => w.TurnedOffAt = Moment, w => w.FailingSince = Moment).ShouldBe(("off", "Off"));
        Status(w => w.TurnedOffAt = Moment, w => w.FailingSince = Moment).ShouldBe(("turnedOff", "Turned off"));
    }

    [Test]
    public void Time_WhenGivenAnyOffset_ShouldBeAUtcLabel()
    {
        WebhookLabels.Time(Moment).ShouldBe("5 Dec 2026, 10:41:07 UTC");
        WebhookLabels.Time(new DateTimeOffset(2026, 12, 5, 17, 41, 7, TimeSpan.FromHours(7))).ShouldBe("5 Dec 2026, 10:41:07 UTC");
    }

    [TestCase(0, "0 ms")]
    [TestCase(142, "142 ms")]
    [TestCase(999, "999 ms")]
    [TestCase(1000, "1.0 s")]
    [TestCase(2100, "2.1 s")]
    public void Duration_WhenGiven_ShouldSayMillisecondsUnderASecond(long milliseconds, string expected)
    {
        WebhookLabels.Duration(milliseconds).ShouldBe(expected);
    }

    private static (string Kind, string Label) Status(params Action<Webhook>[] edits)
    {
        var webhook = new Webhook { Id = "wh_000000", Name = "n", Url = "https://x.test", Events = "", SecretProtected = "", SecretHint = "", Active = true };
        foreach (var edit in edits)
        {
            edit(webhook);
        }

        var status = WebhookStatusLabels.Of(webhook);
        return (status.Kind, status.Label);
    }
}
