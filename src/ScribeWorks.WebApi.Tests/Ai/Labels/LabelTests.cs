using ScribeWorks.WebApi.Features.Ai.Labels;

namespace ScribeWorks.WebApi.Tests.Ai.Labels;

[TestFixture]
public class LabelTests
{
    [TestCase(0.0159, "$0.016")]
    [TestCase(0.0183, "$0.018")]
    [TestCase(0.0275, "$0.028")]
    [TestCase(0.0011, "$0.001")]
    [TestCase(3.841, "$3.84")]
    [TestCase(18.4249, "$18.42")]
    public void Money_ShouldRoundLikeTheMockups(double usd, string expected)
    {
        MoneyLabels.Cost((decimal)usd).ShouldBe(expected);
    }

    [Test]
    public void Money_ShouldFormatTheOtherLabelsLikeTheMockups()
    {
        MoneyLabels.Left(18.42m).ShouldBe("$18.42 left");
        MoneyLabels.Exact(0.00429m).ShouldBe("$0.0043");
        MoneyLabels.PerMillion(0.075m, false).ShouldBe("$0.075");
        MoneyLabels.PerMillion(0.2m, false).ShouldBe("$0.20");
        MoneyLabels.PerMillion(15m, false).ShouldBe("$15.00");
        MoneyLabels.PerMillion(null, true).ShouldBe("Free");
        MoneyLabels.PerMillion(null, false).ShouldBe("No price");
    }

    [Test]
    public void Money_WhenZero_ShouldSayFree()
    {
        MoneyLabels.Cost(0m).ShouldBe("free");
        MoneyLabels.Exact(0m).ShouldBe("free");
    }

    [Test]
    public void Tokens_ShouldUseMillionsAboveAMillion()
    {
        TokenLabels.Count(4_620_000).ShouldBe("4.62M");
        TokenLabels.Count(1_000_000).ShouldBe("1.00M");
        TokenLabels.Count(999_999).ShouldBe("999,999");
        TokenLabels.InOut(14210, 812).ShouldBe("14,210 in · 812 out");
        TokenLabels.Context(40960).ShouldBe("41k");
        TokenLabels.Context(131072).ShouldBe("131k");
        TokenLabels.Context(8192).ShouldBe("8k");
        TokenLabels.Context(1_000_000).ShouldBe("1M");
    }

    [Test]
    public void PerHour_ShouldUseTheTaskTokens()
    {
        PerHourEstimate.Tokens("summary").ShouldBe((12_000, 800));
        PerHourEstimate.Tokens("default").ShouldBe((12_000, 800));
        PerHourEstimate.Tokens("cleanup").ShouldBe((12_000, 12_000));
        PerHourEstimate.Label("summary", 1m, 5m, false).ShouldBe("$0.016");
        PerHourEstimate.Label("cleanup", 1m, 5m, false).ShouldBe("$0.072");
        PerHourEstimate.Label("cleanup", null, null, true).ShouldBe("free");
        PerHourEstimate.Label("summary", null, null, false).ShouldBe("No price");
    }
}
