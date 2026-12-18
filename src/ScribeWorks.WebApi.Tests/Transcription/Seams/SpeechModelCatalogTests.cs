using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Tests.Transcription.Seams;

// K1: the catalog of local speech models. A file is pinned by revision, size and sha256, so a download can be checked.
[TestFixture]
public class SpeechModelCatalogTests
{
    // Lower-case hex of exactly this many characters.
    private static bool IsHex(string value, int length) => value.Length == length && value.All(c => c is (>= '0' and <= '9') or (>= 'a' and <= 'f'));

    [Test]
    public void All_ShouldListTheFourModelsInOrder()
    {
        SpeechModelCatalog.All.Select(m => m.Id).ShouldBe(["whisper-large-v3-turbo-int8", "cohere-transcribe-v1-int8", "parakeet-tdt-0.6b-v3-int8", "whisper-large-v3-int8"]);
    }

    [Test]
    public void All_ShouldHaveUniqueIds()
    {
        SpeechModelCatalog.All.Select(m => m.Id).Distinct().Count().ShouldBe(SpeechModelCatalog.All.Count);
    }

    [TestCaseSource(nameof(Models))]
    public void Model_ShouldPinARevisionAndEveryFileToTheHuggingFaceValues(LocalSpeechModel model)
    {
        IsHex(model.Revision, 40).ShouldBeTrue(model.Revision);
        model.Files.ShouldNotBeEmpty();
        foreach (var file in model.Files)
        {
            file.Url.ShouldBe($"https://huggingface.co/{model.HfRepo}/resolve/{model.Revision}/{file.Name}");
            file.Bytes.ShouldBeGreaterThan(0);
            IsHex(file.Sha256, 64).ShouldBeTrue($"{file.Name}: {file.Sha256}");
        }

        model.SizeBytes.ShouldBe(model.Files.Sum(f => f.Bytes));
        model.Languages.ShouldContain("en");
        model.MinMemoryBytes.ShouldBeGreaterThan(model.SizeBytes);
    }

    [Test]
    public void MinMemoryBytes_ShouldBeTheMeasuredPeakPlusHeadroom()
    {
        SpeechModelCatalog.All.Select(m => m.MinMemoryBytes).ShouldBe([3_500_000_000L, 5_000_000_000L, 2_500_000_000L, 7_000_000_000L]);
    }

    [Test]
    public void Find_ShouldAnswerByIdAndNullForAnUnknownOne()
    {
        SpeechModelCatalog.Find("cohere-transcribe-v1-int8")!.Engine.ShouldBe(SpeechEngineKind.CohereTranscribe);
        SpeechModelCatalog.Find("nope").ShouldBeNull();
    }

    [Test]
    public void ParakeetFiles_ShouldMatchThePhonesPinnedRevisionAndHashes()
    {
        var parakeet = SpeechModelCatalog.Find("parakeet-tdt-0.6b-v3-int8")!;
        parakeet.Revision.ShouldBe("ed5d745623472f97cfc2e6c2916ee248798fc5a8");
        parakeet.Files.Single(f => f.Name == "encoder.int8.onnx").Sha256.ShouldBe("1afbe69c1ffdabee94755f42e4daf1d93549131a3da11356bda84fcef0f2c479");
    }

    public static IEnumerable<LocalSpeechModel> Models => SpeechModelCatalog.All;
}
