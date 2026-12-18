using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Tests.Transcription.Seams;

// K2: `local/<modelId>` or `cloud/<providerId as N>/<modelId>`; the model id of a cloud model is everything after the second slash.
[TestFixture]
public class SpeechModelRefTests
{
    private static readonly Guid Provider = Guid.Parse("8f1c2d3e-4a5b-6c7d-8e9f-0a1b2c3d4e5f");

    [Test]
    public void Local_ShouldRoundTrip()
    {
        var model = SpeechModelRef.Local("whisper-large-v3-turbo-int8");
        model.ToString().ShouldBe("local/whisper-large-v3-turbo-int8");
        SpeechModelRef.TryParse(model.ToString(), out var parsed).ShouldBeTrue();
        parsed.ShouldBe(model);
        (parsed.IsCloud, parsed.ProviderId, parsed.ModelId).ShouldBe((false, null, "whisper-large-v3-turbo-int8"));
    }

    [TestCase("whisper-1")]
    [TestCase("openai/whisper-1")]
    [TestCase("openai/gpt-4o-transcribe:2025-03-20")]
    [TestCase("a/b/c:d")]
    public void Cloud_ShouldRoundTripWhateverTheModelIdHolds(string modelId)
    {
        var model = SpeechModelRef.Cloud(Provider, modelId);
        model.ToString().ShouldBe($"cloud/8f1c2d3e4a5b6c7d8e9f0a1b2c3d4e5f/{modelId}");
        SpeechModelRef.TryParse(model.ToString(), out var parsed).ShouldBeTrue();
        parsed.ShouldBe(model);
        (parsed.IsCloud, parsed.ProviderId, parsed.ModelId).ShouldBe((true, Provider, modelId));
    }

    [TestCase(null)]
    [TestCase("")]
    [TestCase("local")]
    [TestCase("local/")]
    [TestCase("local/a/b")]
    [TestCase("cloud/8f1c2d3e4a5b6c7d8e9f0a1b2c3d4e5f")]
    [TestCase("cloud/8f1c2d3e4a5b6c7d8e9f0a1b2c3d4e5f/")]
    [TestCase("cloud/not-a-guid/model")]
    [TestCase("cloud/8f1c2d3e-4a5b-6c7d-8e9f-0a1b2c3d4e5f/model")]
    [TestCase("remote/model")]
    public void TryParse_ShouldRefuseAnythingElse(string? value)
    {
        SpeechModelRef.TryParse(value, out var parsed).ShouldBeFalse();
        parsed.ShouldBeNull();
    }
}
