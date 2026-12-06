using Shouldly;

namespace ScribeWorks.WebApi.Tests.Cleanup.RealModel;

// The Measure against hand-made outputs: no model, no host.
public class VocabularyMeasureTests
{
    private static readonly string[] Terms = ["Kubernetes", "Nguyen", "Go"];

    [Test]
    public void VocabularyMeasure_WhenEveryTermIsRight_ShouldBeOne()
    {
        const string text = "Doctor Nguyen moved the Go service to Kubernetes. Nguyen approved.";

        var result = VocabularyMeasure.Measure(Terms, text, text);

        result.Expected.ShouldBe(4);
        result.Right.ShouldBe(4);
        result.Rate.ShouldBe(1);
    }

    [Test]
    public void VocabularyMeasure_WhenATermIsMisspelt_ShouldCountIt()
    {
        const string expected = "Nguyen moved it to Kubernetes. Nguyen approved the Go build.";
        const string clean = "Nguyen moved it to cooper netties. Win approved the Go build.";

        var result = VocabularyMeasure.Measure(Terms, expected, clean);

        result.Expected.ShouldBe(4);
        result.Right.ShouldBe(2);
        result.Rate.ShouldBe(0.5);
        result.Terms.Single(t => t.Term == "Nguyen").ShouldBe(new TermScore("Nguyen", 2, 1));
        result.Terms.Single(t => t.Term == "Kubernetes").Right.ShouldBe(0);
    }

    [Test]
    public void VocabularyMeasure_WhenTextHasNoSpaces_ShouldStillCount()
    {
        const string expected = "ใช้Kubernetesและ Grafanaทุกวัน";
        const string clean = "ใช้Kubernetesและ กราฟานาทุกวัน";

        var result = VocabularyMeasure.Measure(["Kubernetes", "Grafana", "ทุกวัน"], expected, clean);

        result.Expected.ShouldBe(3);
        result.Terms.Single(t => t.Term == "Kubernetes").Right.ShouldBe(1);
        result.Terms.Single(t => t.Term == "Grafana").Right.ShouldBe(0);
        result.Terms.Single(t => t.Term == "ทุกวัน").Right.ShouldBe(1);
    }

    [Test]
    public void VocabularyMeasure_WhenATermIsRightButWrongCase_ShouldCountItWrong()
    {
        var result = VocabularyMeasure.Measure(["MinIO"], "Back up to MinIO.", "Back up to Minio.");

        result.Right.ShouldBe(0);
    }

    [Test]
    public void VocabularyMeasure_WhenATermIsInsideAnotherWord_ShouldNotCountIt()
    {
        var result = VocabularyMeasure.Measure(["Go"], "We use Go.", "We use Google and Gone.");

        result.Right.ShouldBe(0);
        VocabularyMeasure.Count("Google Go gone Go.", "Go").ShouldBe(2);
    }

    [Test]
    public void VocabularyMeasure_WhenTheCleanTextRepeatsATerm_ShouldNotScoreMoreThanExpected()
    {
        var result = VocabularyMeasure.Measure(["Loki", "Nguyen"], "Loki and Nguyen.", "Loki Loki Loki and Win.");

        result.Right.ShouldBe(1);
        result.Rate.ShouldBe(0.5);
    }

    [Test]
    public void VocabularyMeasure_WhenNoTermIsExpected_ShouldBeOne()
    {
        VocabularyMeasure.Measure(["Loki"], "Nothing here.", "Nothing here.").Rate.ShouldBe(1);
    }

    [Test]
    public void VocabularyMeasure_WhenCombined_ShouldPoolOccurrencesAcrossTranscripts()
    {
        var a = VocabularyMeasure.Measure(["Loki"], "Loki Loki", "Loki x");
        var b = VocabularyMeasure.Measure(["Loki", "Grafana"], "Loki Grafana", "Loki Grafana");

        var all = MeasureResult.Combine([a, b]);

        all.Expected.ShouldBe(4);
        all.Right.ShouldBe(3);
        all.Rate.ShouldBe(0.75);
    }
}
