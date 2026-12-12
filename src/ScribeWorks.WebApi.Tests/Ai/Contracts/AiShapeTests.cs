using System.Text.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Features.Ai.Setup;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Ai.Contracts;

/// <summary>Every golden in src/contracts/ai/ deserialises into its record and serialises back to the same shape.</summary>
[TestFixture]
public class AiShapeTests
{
    [Test]
    public void SettingsAdmin_ShouldMatchItsRecord()
    {
        RoundTrip<AiSettingsView>("ai/settings-admin.json").ShouldNotBeNull();
    }

    [Test]
    public void SettingsMember_ShouldMatchItsRecord()
    {
        RoundTrip<AiSettingsView>("ai/settings-member.json").ShouldNotBeNull();
    }

    [Test]
    public void SettingsNotSetUp_ShouldMatchItsRecord()
    {
        RoundTrip<AiSettingsView>("ai/settings-not-set-up.json").ShouldNotBeNull();
    }

    [Test]
    public void SettingsEnvLocked_ShouldMatchItsRecord()
    {
        RoundTrip<AiSettingsView>("ai/settings-env-locked.json").ShouldNotBeNull();
    }

    [Test]
    public void Provider_ShouldMatchItsRecord()
    {
        RoundTrip<ProviderView>("ai/provider.json").ShouldNotBeNull();
    }

    [Test]
    public void AddProviderRequest_ShouldMatchItsRecord()
    {
        RoundTrip<AddProviderRequest>("ai/add-provider-request.json").ShouldNotBeNull();
    }

    [Test]
    public void UpdateProviderRequest_ShouldMatchItsRecord()
    {
        RoundTrip<UpdateProviderRequest>("ai/update-provider-request.json").ShouldNotBeNull();
    }

    [Test]
    public void DiscoverRequest_ShouldMatchItsRecord()
    {
        RoundTrip<DiscoverRequest>("ai/discover-request.json").ShouldNotBeNull();
    }

    [Test]
    public void DiscoveryOllama_ShouldMatchItsRecord()
    {
        RoundTrip<DiscoveryView>("ai/discovery-ollama.json").ShouldNotBeNull();
    }

    [Test]
    public void KeyCheckRequest_ShouldMatchItsRecord()
    {
        RoundTrip<KeyCheckRequest>("ai/key-check-request.json").ShouldNotBeNull();
    }

    [Test]
    public void KeyCheck_ShouldMatchItsRecord()
    {
        RoundTrip<KeyCheckView>("ai/key-check.json").ShouldNotBeNull();
    }

    [Test]
    public void TaskModelRequest_ShouldMatchItsRecord()
    {
        RoundTrip<TaskModelRequest>("ai/task-model-request.json").ShouldNotBeNull();
    }

    [Test]
    public void PrivacyRequest_ShouldMatchItsRecord()
    {
        RoundTrip<PrivacyRequest>("ai/privacy-request.json").ShouldNotBeNull();
    }

    [Test]
    public void Alerts_ShouldMatchItsRecord()
    {
        RoundTrip<AiAlertView[]>("ai/alerts.json").ShouldNotBeNull();
    }

    [Test]
    public void Picker_ShouldMatchItsRecord()
    {
        RoundTrip<PickerView>("ai/picker.json").ShouldNotBeNull();
    }

    [Test]
    public void Samples_ShouldMatchItsRecord()
    {
        RoundTrip<SampleRecordingView[]>("ai/samples.json").ShouldNotBeNull();
    }

    [Test]
    public void ModelTestRequest_ShouldMatchItsRecord()
    {
        RoundTrip<ModelTestRequest>("ai/model-test-request.json").ShouldNotBeNull();
    }

    [Test]
    public void TestResult_ShouldMatchItsRecord()
    {
        RoundTrip<ModelTestView>("ai/test-result.json").ShouldNotBeNull();
    }

    [Test]
    public void RecordingAi_ShouldMatchItsRecord()
    {
        RoundTrip<RecordingAiView>("ai/recording-ai.json").ShouldNotBeNull();
    }

    [Test]
    public void RecordingAiFallbackSplit_ShouldMatchItsRecord()
    {
        RoundTrip<RecordingAiView>("ai/recording-ai-fallback-split.json").ShouldNotBeNull();
    }

    [Test]
    public void RecordingAiWaiting_ShouldMatchItsRecord()
    {
        RoundTrip<RecordingAiView>("ai/recording-ai-waiting.json").ShouldNotBeNull();
    }

    [Test]
    public void UsageAdmin_ShouldMatchItsRecord()
    {
        RoundTrip<UsageView>("ai/usage-admin.json").ShouldNotBeNull();
    }

    [Test]
    public void UsageMember_ShouldMatchItsRecord()
    {
        RoundTrip<UsageView>("ai/usage-member.json").ShouldNotBeNull();
    }

    [Test]
    public void QuickSetupRequest_ShouldMatchItsRecord()
    {
        RoundTrip<QuickSetupRequest>("ai/quick-setup-request.json").ShouldNotBeNull();
    }

    [Test]
    public void QuickSetup_ShouldMatchItsRecord()
    {
        RoundTrip<QuickSetupView>("ai/quick-setup.json").ShouldNotBeNull();
    }

    [Test]
    public void EveryGolden_ShouldHaveAShapeTest()
    {
        var tested = File.ReadAllText(SourcePath()).Split('"').Where(x => x.StartsWith("ai/", StringComparison.Ordinal)).Select(x => x[3..]).ToHashSet();

        var untested = AiGoldens.JsonNames().Where(n => !tested.Contains(n));

        untested.ShouldBeEmpty();
    }

    private static string SourcePath([System.Runtime.CompilerServices.CallerFilePath] string path = "") => path;

    private static JsonNode? RoundTrip<T>(string goldenPath)
        where T : class
    {
        var record = Golden.Load(goldenPath).Deserialize<T>(JsonSerializerOptions.Web);
        record.ShouldNotBeNull();
        JsonNode? actual = JsonSerializer.SerializeToNode(record, JsonSerializerOptions.Web);
        ContractShape.AssertMatches(actual, goldenPath);
        return actual;
    }
}
