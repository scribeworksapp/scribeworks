using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Transcription.Admin.Cloud;
using ScribeWorks.WebApi.Features.Transcription.Contracts;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Tests.Live.Journeys;
using ScribeWorks.WebApi.Tests.Speakers;
using ScribeWorks.WebApi.Tests.Summaries.Settings;

namespace ScribeWorks.WebApi.Tests.Transcription.Admin;

// Settings › Transcription, the hosted side: the cloud switch, the list a provider gives, adding and removing a model.
[TestFixture]
public class CloudAdminTests : CloudAdminFixture
{
    [Test]
    public async Task EveryCloudRoute_WhenNotAdmin_ShouldAnswer403AndChangeNothing()
    {
        var provider = await OpenRouterAsync();
        using var member = ClientFor(await TestUsers.ApprovedAsync("cloud-admin-member@example.test"));

        var responses = new[]
        {
            await member.PutAsJsonAsync($"{ROUTE}/cloud-allowed", new SetCloudSpeechAllowedRequest(true)),
            await AvailableAsync(provider.Id, member),
            await member.PostAsJsonAsync($"{ROUTE}/cloud", new AddCloudSpeechModelRequest(provider.Id, "openai/whisper-1")),
            await member.DeleteAsync($"{ROUTE}/cloud?ref={Ref(provider.Id, "openai/whisper-1")}"),
        };

        responses.ShouldAllBe(r => r.StatusCode == HttpStatusCode.Forbidden);
        Llm.Requests.ShouldBeEmpty();
        (await OffersAsync()).ShouldBeEmpty();
        (await PageAsync()).CloudAllowed.ShouldBeFalse();
    }

    [Test]
    public async Task EveryCloudRoute_WhenSignedOut_ShouldAnswer401()
    {
        var responses = new[]
        {
            await AnonymousClient.PutAsJsonAsync($"{ROUTE}/cloud-allowed", new SetCloudSpeechAllowedRequest(true)),
            await AnonymousClient.GetAsync($"{ROUTE}/cloud/available?providerId={Guid.NewGuid()}"),
            await AnonymousClient.PostAsJsonAsync($"{ROUTE}/cloud", new AddCloudSpeechModelRequest(Guid.NewGuid(), "openai/whisper-1")),
            await AnonymousClient.DeleteAsync($"{ROUTE}/cloud?ref=cloud/x"),
        };

        responses.ShouldAllBe(r => r.StatusCode == HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task CloudAllowed_WhenSwitched_ShouldAnswerThePageAndStampOnlyARealChange()
    {
        var on = await AllowCloudAsync(true);

        (await on.Content.ReadFromJsonAsync<TranscriptionAdminView>())!.CloudAllowed.ShouldBeTrue();
        var first = Clock.GetUtcNow();
        (await ReadDbAsync(db => db.ServerSettings.AsNoTracking().Select(s => s.CloudSpeechChangedAt).SingleAsync())).ShouldBe(first);

        Clock.Advance(TimeSpan.FromHours(1));
        await AllowCloudAsync(true);
        (await ReadDbAsync(db => db.ServerSettings.AsNoTracking().Select(s => s.CloudSpeechChangedAt).SingleAsync())).ShouldBe(first);

        var off = await AllowCloudAsync(false);

        (await off.Content.ReadFromJsonAsync<TranscriptionAdminView>())!.CloudAllowed.ShouldBeFalse();
        (await ReadDbAsync(db => db.ServerSettings.AsNoTracking().Select(s => s.CloudSpeechAllowed).SingleAsync())).ShouldBeFalse();
    }

    [Test]
    public async Task Available_ForOpenRouter_ShouldAskItsSpeechListAndShowPricesPerHour()
    {
        var provider = await OpenRouterAsync();
        OpenRouterIs(("openai/whisper-large-v3", "Whisper large-v3", "0.0000305556"), ("cohere/transcribe", "Cohere Transcribe", "0.00001"));
        await AddAsync(provider.Id, "cohere/transcribe");

        var list = await ListOfAsync(await AvailableAsync(provider.Id));

        Llm.Requests.ShouldContain($"GET /api/v1/audio/transcriptions/models Bearer {KEY}");
        Llm.Requests.ShouldContain($"GET /api/v1/models Bearer {KEY}");
        list.Count.ShouldBe(2);
        var whisper = list.Single(m => m!["modelId"]!.GetValue<string>() == "openai/whisper-large-v3")!;
        whisper["label"]!.GetValue<string>().ShouldBe("Whisper large-v3");
        whisper["priceLabel"]!.GetValue<string>().ShouldBe("$0.11 / hour");
        whisper["detailLabel"]!.GetValue<string>().ShouldBe("99 languages · Groq, DeepInfra");
        whisper["added"]!.GetValue<bool>().ShouldBeFalse();
        var cohere = list.Single(m => m!["modelId"]!.GetValue<string>() == "cohere/transcribe")!;
        cohere["priceLabel"]!.GetValue<string>().ShouldBe("$0.04 / hour");
        cohere["added"]!.GetValue<bool>().ShouldBeTrue();
    }

    [TestCase(CUSTOM_BASE)]
    [TestCase("https://speech.example.test")]
    [TestCase("https://speech.example.test/v1/")]
    public async Task Available_ForACustomProvider_ShouldKeepOnlyModelsWhoseNameSaysSpeech(string baseUrl)
    {
        var provider = await CustomAsync(baseUrl: baseUrl);
        ListIds("whisper-1", "gpt-4o-transcribe", "llama3.1:8b", "my-ASR-model", "text-embedding-3", "tts-speech-1", "nvidia/parakeet-tdt", "gpt-4o");

        var list = await ListOfAsync(await AvailableAsync(provider.Id));

        Llm.Requests.ShouldContain($"GET /v1/models Bearer {KEY}");
        list.Select(m => m!["modelId"]!.GetValue<string>()).ShouldBe(["gpt-4o-transcribe", "my-ASR-model", "nvidia/parakeet-tdt", "tts-speech-1", "whisper-1"]);
        list.ShouldAllBe(m => m!["priceLabel"] == null);
        list.Single(m => m!["modelId"]!.GetValue<string>() == "whisper-1")!["detailLabel"]!.GetValue<string>().ShouldBe("99 languages");
        list.Single(m => m!["modelId"]!.GetValue<string>() == "my-ASR-model")!["detailLabel"]!.GetValue<string>().ShouldBe("Many languages");
    }

    [Test]
    public async Task Available_ForAProviderThatIsNotThere_ShouldAnswer404()
    {
        var response = await AvailableAsync(Guid.NewGuid());

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        Llm.Requests.ShouldBeEmpty();
    }

    [Test]
    public async Task Available_ForALocalServer_ShouldAnswer400WithoutAskingIt()
    {
        var provider = await ProviderAsync(ProviderKind.Local, "http://localhost:11434/v1", "Home box");

        var response = await AvailableAsync(provider.Id);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        Llm.Requests.ShouldBeEmpty();
    }

    [Test]
    public async Task Add_ThenTheList_ShouldShowItAddedAndThePageShowItsRow()
    {
        var provider = await OpenRouterAsync();
        OpenRouterIs(("openai/whisper-large-v3", "Whisper large-v3", "0.0000305556"));

        var response = await AddAsync(provider.Id, "openai/whisper-large-v3");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var row = (await response.Content.ReadFromJsonAsync<TranscriptionAdminView>())!.CloudModels.Single();
        row.ShouldBe(new CloudModelRowView(Ref(provider.Id, "openai/whisper-large-v3"), provider.Id, "OpenRouter", "openai/whisper-large-v3", "Whisper large-v3", "99 languages", "$0.11 / hour", false, false));
        var stored = (await OffersAsync()).Single();
        (stored.IsCloud, stored.ProviderId, stored.Offered, stored.IsDefault, stored.DeletedAt, stored.AddedAt).ShouldBe((true, provider.Id, false, false, null, Clock.GetUtcNow()));
        (await ListOfAsync(await AvailableAsync(provider.Id)))[0]!["added"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public async Task Add_WithATypedIdTheProviderDoesNotList_ShouldAddItWithItsIdAsTheLabel()
    {
        var provider = await CustomAsync();
        ListIds("whisper-1");

        (await AddAsync(provider.Id, "  my-own-asr  ")).EnsureSuccessStatusCode();

        var stored = (await OffersAsync()).Single();
        (stored.ModelId, stored.Label, stored.PriceLabel).ShouldBe(("my-own-asr", "my-own-asr", null));
    }

    [Test]
    public async Task Add_WhenTheProviderCannotBeAsked_ShouldStillAddWhatTheAdminTyped()
    {
        var provider = await OpenRouterAsync();
        Llm.Respond = _ => FakeLlmHandler.Json(HttpStatusCode.InternalServerError, "{}");

        var response = await AddAsync(provider.Id, "openai/whisper-1");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await OffersAsync()).Single().Label.ShouldBe("openai/whisper-1");
    }

    [Test]
    public async Task Add_Twice_ShouldKeepOneRowAndAnswerAdded()
    {
        var provider = await CustomAsync();
        ListIds("whisper-1");
        await AddOfferedAsync(provider.Id, "whisper-1", isDefault: true);

        var again = await AddAsync(provider.Id, "whisper-1");

        again.StatusCode.ShouldBe(HttpStatusCode.OK);
        var stored = (await OffersAsync()).Single();
        (stored.Offered, stored.IsDefault).ShouldBe((true, true));
    }

    [Test]
    public async Task Add_WhenTwoAdminsAddTheSameModelAtOnce_ShouldAnswerAddedForBothWithOneRow()
    {
        var provider = await CustomAsync();
        ListIds("whisper-1");

        var both = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => AddAsync(provider.Id, "whisper-1")));

        both.ShouldAllBe(r => r.StatusCode == HttpStatusCode.OK);
        (await OffersAsync()).Count.ShouldBe(1);
    }

    [Test]
    public async Task Add_AfterRemoving_ShouldBringTheRowBackNotOfferedAndNotTheDefault()
    {
        var provider = await CustomAsync();
        ListIds("whisper-1");
        await AddOfferedAsync(provider.Id, "whisper-1", isDefault: true);
        (await RemoveAsync(Ref(provider.Id, "whisper-1"))).EnsureSuccessStatusCode();
        Clock.Advance(TimeSpan.FromDays(2));

        var response = await AddAsync(provider.Id, "whisper-1");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var stored = (await OffersAsync()).Single();
        (stored.DeletedAt, stored.Offered, stored.IsDefault, stored.AddedAt).ShouldBe((null, false, false, Clock.GetUtcNow()));
        (await response.Content.ReadFromJsonAsync<TranscriptionAdminView>())!.CloudModels.Single().Offered.ShouldBeFalse();
    }

    [Test]
    public async Task Add_AfterRemoving_ShouldTakeTheLabelAndPriceTheProviderGivesNow()
    {
        var provider = await OpenRouterAsync();
        OpenRouterIs(("openai/whisper-1", "Whisper", "0.0001"));
        await AddAsync(provider.Id, "openai/whisper-1");
        await RemoveAsync(Ref(provider.Id, "openai/whisper-1"));
        OpenRouterIs(("openai/whisper-1", "Whisper one", "0.00005"));

        await AddAsync(provider.Id, "openai/whisper-1");

        var stored = (await OffersAsync()).Single();
        (stored.Label, stored.PriceLabel).ShouldBe(("Whisper one", "$0.18 / hour"));
    }

    [TestCase("")]
    [TestCase("   ")]
    [TestCase("bad\nid")]
    public async Task Add_WithAnIdThatIsNotUsable_ShouldAnswer400(string modelId)
    {
        var provider = await CustomAsync();

        var response = await AddAsync(provider.Id, modelId);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await OffersAsync()).ShouldBeEmpty();
    }

    [Test]
    public async Task Add_WithAnIdTooLongForARow_ShouldAnswer400()
    {
        var provider = await CustomAsync();

        var response = await AddAsync(provider.Id, new string('m', SpeechModelOffer.MODEL_ID_MAX + 1));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await OffersAsync()).ShouldBeEmpty();
    }

    [Test]
    public async Task Add_ForAProviderThatIsNotThere_ShouldAnswer404AndForALocalServer400()
    {
        var local = await ProviderAsync(ProviderKind.Local, "http://localhost:11434/v1", "Home box");

        (await AddAsync(Guid.NewGuid(), "whisper-1")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await AddAsync(local.Id, "whisper-1")).StatusCode.ShouldBe(HttpStatusCode.BadRequest);

        (await OffersAsync()).ShouldBeEmpty();
    }

    [Test]
    public async Task Remove_ShouldSoftDeleteTheOfferAndClearOfferedAndDefaultTogether()
    {
        var provider = await CustomAsync();
        await AddOfferedAsync(provider.Id, "whisper-1", isDefault: true);
        (await PageAsync()).DefaultRef.ShouldBe(Ref(provider.Id, "whisper-1"));

        var response = await RemoveAsync(Ref(provider.Id, "whisper-1"));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var page = (await response.Content.ReadFromJsonAsync<TranscriptionAdminView>())!;
        page.CloudModels.ShouldBeEmpty();
        page.DefaultRef.ShouldBeNull();
        var stored = (await OffersAsync()).Single();
        (stored.DeletedAt, stored.Offered, stored.IsDefault).ShouldBe((Clock.GetUtcNow(), false, false));
    }

    [Test]
    public async Task Offer_WhenAnotherAdminRemovesTheModelJustBeforeTheWrite_ShouldAnswer404AndKeepItRemoved()
    {
        var provider = await CustomAsync();
        (await AddAsync(provider.Id, "whisper-1")).EnsureSuccessStatusCode();
        BeforeOfferUpdate.Run(async () => (await RemoveAsync(Ref(provider.Id, "whisper-1"))).EnsureSuccessStatusCode());

        var response = await OfferAsync(Ref(provider.Id, "whisper-1"), true);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        var stored = (await OffersAsync()).Single();
        (stored.DeletedAt is not null, stored.Offered, stored.IsDefault).ShouldBe((true, false, false));
    }

    [Test]
    public async Task Add_WithTheLongestIdARowKeeps_ShouldAddOfferAndRemoveIt()
    {
        var provider = await CustomAsync();
        var longest = "Org/" + new string('M', SpeechModelOffer.MODEL_ID_MAX - 4);

        await AddOfferedAsync(provider.Id, longest, isDefault: true);

        (await PageAsync()).DefaultRef.ShouldBe(Ref(provider.Id, longest));
        (await RemoveAsync(Ref(provider.Id, longest).Replace(provider.Id.ToString("N"), provider.Id.ToString("N").ToUpperInvariant(), StringComparison.Ordinal))).EnsureSuccessStatusCode();
        (await PageAsync()).CloudModels.ShouldBeEmpty();
    }

    [Test]
    public async Task Remove_ShouldLeaveAnotherModelsOfferAndDefaultAlone()
    {
        var provider = await CustomAsync();
        OnInstance(TURBO);
        (await OfferAsync("local/" + TURBO, true)).EnsureSuccessStatusCode();
        (await DefaultAsync("local/" + TURBO)).EnsureSuccessStatusCode();
        await AddOfferedAsync(provider.Id, "whisper-1");

        await RemoveAsync(Ref(provider.Id, "whisper-1"));

        (await PageAsync()).DefaultRef.ShouldBe("local/" + TURBO);
        (await OffersAsync()).Single(o => !o.IsCloud).Offered.ShouldBeTrue();
    }

    [Test]
    public async Task Remove_WhenAlreadyRemoved_ShouldAnswerRemovedAndKeepTheFirstStamp()
    {
        var provider = await CustomAsync();
        await AddOfferedAsync(provider.Id, "whisper-1");
        await RemoveAsync(Ref(provider.Id, "whisper-1"));
        var first = Clock.GetUtcNow();
        Clock.Advance(TimeSpan.FromHours(1));

        var again = await RemoveAsync(Ref(provider.Id, "whisper-1"));

        again.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await OffersAsync()).Single().DeletedAt.ShouldBe(first);
    }

    [TestCase("cloud/6f1d3c52a8e44b0f9a7d2b6c1e5f4a30/never/added")]
    [TestCase("not a ref")]
    [TestCase("local/whisper-large-v3-turbo-int8")]
    public async Task Remove_WhenThereIsNoSuchCloudModel_ShouldAnswer404(string modelRef)
    {
        var response = await RemoveAsync(modelRef);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Remove_ForALocalRefThatHasARow_ShouldNotTouchIt()
    {
        OnInstance(TURBO);
        (await OfferAsync("local/" + TURBO, true)).EnsureSuccessStatusCode();

        var response = await RemoveAsync("local/" + TURBO);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        var stored = (await OffersAsync()).Single();
        (stored.DeletedAt, stored.Offered).ShouldBe((null, true));
    }

    [Test]
    public async Task Page_WhenOnlyAHostedModelIsOfferedAndHostedModelsAreNotAllowed_ShouldSayNoModelIsOffered()
    {
        var provider = await CustomAsync();
        await AddOfferedAsync(provider.Id, "whisper-1");
        (await Client.PutAsJsonAsync($"{ROUTE}/enabled", new SetTranscriptionEnabledRequest(true))).EnsureSuccessStatusCode();

        var off = await PageAsync();
        await AllowCloudAsync(true);
        var on = await PageAsync();

        off.EnabledNote.ShouldBe("On, but no model is offered yet, so phones show nothing.");
        on.EnabledNote.ShouldBe("On. People turn it on for themselves on their phone.");
    }

    [Test]
    public async Task Page_ShouldListProvidersThatCanTranscribeWithoutKeysAndNotLocalServers()
    {
        var openRouter = await OpenRouterAsync();
        var custom = await CustomAsync("Speech host");
        await ProviderAsync(ProviderKind.Local, "http://localhost:11434/v1", "Home box");

        var response = await Client.GetAsync(ROUTE);

        var body = await response.Content.ReadAsStringAsync();
        body.ShouldNotContain(KEY);
        var page = (await response.Content.ReadFromJsonAsync<TranscriptionAdminView>())!;
        page.Providers.OrderBy(p => p.Name).ShouldBe(
        [
            new SpeechProviderView(openRouter.Id, "OpenRouter", "OpenRouter", "openrouter.ai"),
            new SpeechProviderView(custom.Id, "Speech host", "Custom endpoint", "speech.example.test"),
        ]);
    }

    [Test]
    public async Task Page_WhenTheProviderOfAModelWasRemoved_ShouldStillListTheRow()
    {
        var provider = await CustomAsync();
        await AddOfferedAsync(provider.Id, "whisper-1");
        await ChangeDbAsync(async db => (await db.LlmProviders.SingleAsync(p => p.Id == provider.Id)).DeletedAt = Clock.GetUtcNow());

        var row = (await PageAsync()).CloudModels.Single();

        row.ProviderName.ShouldBe("Removed provider");
        row.Offered.ShouldBeTrue();
    }

    [Test]
    public async Task EveryChange_WhenItChangesSomething_ShouldTellTheAdminsOnce()
    {
        var provider = await CustomAsync();
        using var scope = Factory.Services.CreateScope();
        var live = new RecordingLiveEvents();
        var admin = ActivatorUtilities.CreateInstance<CloudSpeechAdmin>(scope.ServiceProvider, live);

        await admin.SetAllowedAsync(true);
        live.ToAdmins.Count.ShouldBe(1);
        await admin.AddAsync(provider.Id, "whisper-1");
        live.ToAdmins.Count.ShouldBe(2);
        await admin.RemoveAsync(Ref(provider.Id, "whisper-1"));
        live.ToAdmins.Count.ShouldBe(3);
        await admin.AddAsync(provider.Id, "whisper-1");
        live.ToAdmins.Count.ShouldBe(4);

        // Nothing changes, so nobody is told.
        await admin.SetAllowedAsync(true);
        await admin.AddAsync(provider.Id, "whisper-1");
        live.ToAdmins.Count.ShouldBe(4);
        await admin.RemoveAsync(Ref(provider.Id, "whisper-1"));
        await admin.RemoveAsync(Ref(provider.Id, "whisper-1"));

        live.ToAdmins.Count.ShouldBe(5);
        live.ToAdmins.ShouldAllBe(e => e is TranscriptionChanged);
    }

    [Test]
    public async Task EveryChange_WhenTheLiveMessageCannotBeSent_ShouldStillBeSaved()
    {
        var provider = await CustomAsync();
        using var scope = Factory.Services.CreateScope();
        var admin = ActivatorUtilities.CreateInstance<CloudSpeechAdmin>(scope.ServiceProvider, new ThrowingLiveEvents());

        await admin.SetAllowedAsync(true);
        await admin.AddAsync(provider.Id, "whisper-1");
        await admin.RemoveAsync(Ref(provider.Id, "whisper-1"));
        await admin.AddAsync(provider.Id, "whisper-1");

        (await PageAsync()).CloudAllowed.ShouldBeTrue();
        (await OffersAsync()).Single().DeletedAt.ShouldBeNull();
    }

}
