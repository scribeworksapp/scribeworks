using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Tests.Ai.Api;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Transcription.Usage;

[TestFixture]
public class SpeechLabelTests : AiApiFixture
{
    [Test]
    public async Task Providers_ShouldCountOnlyOfferedCloudModelsOfEach()
    {
        var two = await CloudProviderAsync("Two speech models");
        var one = await CloudProviderAsync("One speech model");
        await CloudProviderAsync("No speech models");
        var removed = await CloudProviderAsync("Only removed");
        await OfferAsync(two, "a", offered: true);
        await OfferAsync(two, "b", offered: true);
        await OfferAsync(two, "not-offered", offered: false);
        await OfferAsync(two, "removed", offered: true, removed: true);
        await OfferAsync(one, "c", offered: true);
        await OfferAsync(removed, "gone", offered: true, removed: true);
        await OfferAsync(null, "local-model", offered: true, local: true);

        var labels = await LabelsAsync();

        labels["Two speech models"].ShouldBe("2 speech models");
        labels["One speech model"].ShouldBe("1 speech model");
        labels["No speech models"].ShouldBe("None");
        labels["Only removed"].ShouldBe("None");
    }

    [Test]
    public async Task ProviderPut_ShouldReturnTheSameSpeechLabelAsTheSettingsView()
    {
        var provider = await Ai.ProviderAsync(p =>
        {
            p.Name = "Put provider";
            p.Kind = ProviderKind.Custom;
            p.Where = ModelWhere.Cloud;
        });
        await OfferAsync(provider.Id, "x", offered: true);
        var body = Golden.Load("ai/update-provider-request.json");

        var put = await AiApiTestData.JsonOf(await Client.PutAsJsonAsync($"/api/settings/ai/providers/{provider.Id}", body));

        put!["speechLabel"]!.GetValue<string>().ShouldBe("1 speech model");
        (await LabelsAsync())[put["name"]!.GetValue<string>()].ShouldBe("1 speech model");
    }

    [TestCase(true, true, true, "Meeting audio goes to a cloud speech model only for people who agreed to it.")]
    [TestCase(false, true, true, "Audio never goes to an LLM.")]
    [TestCase(true, false, true, "Audio never goes to an LLM.")]
    [TestCase(true, true, false, "Audio never goes to an LLM.")]
    public async Task PrivacyNote_ShouldPromiseNoAudioLeavesOnlyWhileNoCloudSpeechModelCanBeUsed(bool enabled, bool allowed, bool offered, string sentence)
    {
        await ChangeAsync(db => db.SpeechModelOffers.ExecuteDeleteAsync());
        await ChangeAsync(db => db.ServerSettings.ExecuteUpdateAsync(set => set.SetProperty(s => s.ServerTranscriptionEnabled, enabled).SetProperty(s => s.CloudSpeechAllowed, allowed)));
        await OfferAsync(await CloudProviderAsync($"Privacy {enabled} {allowed} {offered}"), "speech", offered);

        var view = (await AiApiTestData.JsonOf(await Client.GetAsync("/api/settings/ai")))!;

        view["privacyNote"]!.GetValue<string>().ShouldEndWith(sentence);
    }

    [Test]
    public async Task PrivacyNote_WhenTheOnlyCloudModelsProviderWasRemoved_ShouldSayAudioNeverGoes()
    {
        await ChangeAsync(db => db.SpeechModelOffers.ExecuteDeleteAsync());
        await ChangeAsync(db => db.ServerSettings.ExecuteUpdateAsync(set => set.SetProperty(s => s.ServerTranscriptionEnabled, true).SetProperty(s => s.CloudSpeechAllowed, true)));
        var provider = await CloudProviderAsync("Removed provider");
        await OfferAsync(provider, "speech", offered: true);
        await ChangeAsync(db => db.LlmProviders.Where(p => p.Id == provider).ExecuteUpdateAsync(set => set.SetProperty(p => p.DeletedAt, DateTimeOffset.UnixEpoch)));

        var view = (await AiApiTestData.JsonOf(await Client.GetAsync("/api/settings/ai")))!;

        view["privacyNote"]!.GetValue<string>().ShouldEndWith("Audio never goes to an LLM.");
    }

    private async Task ChangeAsync(Func<AppDbContext, Task> change)
    {
        using var scope = Factory.Services.CreateScope();
        await change(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    private async Task<Guid> CloudProviderAsync(string name)
        => (await Ai.ProviderAsync(p =>
        {
            p.Name = name;
            p.Where = ModelWhere.Cloud;
        })).Id;

    private async Task OfferAsync(Guid? provider, string model, bool offered, bool removed = false, bool local = false)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.SpeechModelOffers.Add(new SpeechModelOffer
        {
            Ref = local ? $"local/{model}" : $"cloud/{provider}/{model}",
            IsCloud = !local,
            ProviderId = provider,
            ModelId = model,
            Label = model,
            Offered = offered,
            AddedAt = Clock.GetUtcNow(),
            DeletedAt = removed ? Clock.GetUtcNow() : null,
        });
        await db.SaveChangesAsync();
    }

    private async Task<Dictionary<string, string>> LabelsAsync()
    {
        var response = await Client.GetAsync("/api/settings/ai");
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = (await AiApiTestData.JsonOf(response))!;
        return view["providers"]!.AsArray().ToDictionary(p => p!["name"]!.GetValue<string>(), p => p!["speechLabel"]!.GetValue<string>());
    }
}
