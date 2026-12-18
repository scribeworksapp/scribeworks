using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Features.Transcription.Contracts;
using ScribeWorks.WebApi.Features.Transcription.Models;
using ScribeWorks.WebApi.Features.Transcription.Requests;
using ScribeWorks.WebApi.Tests.Speakers;
using ScribeWorks.WebApi.Tests.Transcription.Admin;

namespace ScribeWorks.WebApi.Tests.Transcription.Options;

// What the phone may offer: the model list, the default and the consent to send audio to a hosted provider.
[TestFixture]
public class TranscriptionOptionsTests : CloudAdminFixture
{
    private const string OPTIONS = "/api/settings/transcription";

    private const string TURBO_REF = "local/" + TURBO;

    // A model nobody offers, so the server picks its own choice and says so: the way to ask which model a person would get.
    private const string UNOFFERED_REF = "local/" + COHERE;

    [Test]
    public async Task Options_WhenTheSwitchIsOff_ShouldNotBeShownAndSayWhy()
    {
        OnInstance(TURBO);
        await OfferAsync(TURBO_REF, true);

        var view = await OptionsAsync(Client);

        (view.Shown, view.OffLabel, view.DefaultRef).ShouldBe((false, "Your admin hasn't turned on server transcription.", null));
        view.Models.ShouldBeEmpty();
        view.ServerHost.ShouldNotBeNullOrWhiteSpace();
    }

    [Test]
    public async Task Options_WhenOnWithNothingOffered_ShouldNotBeShown()
    {
        await EnableAsync();

        var view = await OptionsAsync(Client);

        view.Shown.ShouldBeFalse();
        view.Models.ShouldBeEmpty();
        view.OffLabel.ShouldBe("Your admin hasn't offered a speech model on the server yet.");
    }

    [Test]
    public async Task Options_WhenOnWithALocalOffer_ShouldBeShownWithThatModel()
    {
        await EnableAsync();
        OnInstance(TURBO);
        await OfferAsync(TURBO_REF, true);
        await DefaultAsync(TURBO_REF);

        var view = await OptionsAsync(Client);

        (view.Shown, view.OffLabel, view.DefaultRef).ShouldBe((true, null, TURBO_REF));
        var model = view.Models.ShouldHaveSingleItem();
        (model.Ref, model.Name, model.Where, model.ProviderName, model.ProviderHost, model.IsDefault, model.NeedsConsent, model.PolicyUrl)
            .ShouldBe((TURBO_REF, "Whisper large-v3-turbo · int8", "server", null, null, true, false, null));
        model.DetailLabel.ShouldBe("1.0 GB · 99 languages");
        model.Languages.ShouldBe(SpeechModelCatalog.Find(TURBO)!.Languages);
    }

    [Test]
    public async Task Options_WhenAnOfferWasTakenBackOrRemoved_ShouldNotListIt()
    {
        await EnableAsync();
        OnInstance(TURBO, PARAKEET);
        await OfferAsync(TURBO_REF, true);
        await OfferAsync("local/" + PARAKEET, true);
        await OfferAsync("local/" + PARAKEET, false);
        var provider = await CustomAsync();
        await AllowCloudAsync(true);
        await AddOfferedAsync(provider.Id, "whisper-1");
        await RemoveAsync(Ref(provider.Id, "whisper-1"));

        var view = await OptionsAsync(Client);

        view.Models.Select(m => m.Ref).ShouldBe([TURBO_REF]);
    }

    [Test]
    public async Task Options_WhenACloudModelIsOfferedWhileCloudIsOff_ShouldNotListIt()
    {
        await EnableAsync();
        OnInstance(TURBO);
        await OfferAsync(TURBO_REF, true);
        var provider = await CustomAsync();
        await AddOfferedAsync(provider.Id, "whisper-1");

        var view = await OptionsAsync(Client);

        view.Models.Select(m => m.Ref).ShouldBe([TURBO_REF]);
    }

    [Test]
    public async Task Options_WhenOnlyACloudModelIsOfferedWhileCloudIsOff_ShouldNotBeShown()
    {
        await EnableAsync();
        var provider = await CustomAsync();
        await AddOfferedAsync(provider.Id, "whisper-1");

        var view = await OptionsAsync(Client);

        view.Shown.ShouldBeFalse();
        view.Models.ShouldBeEmpty();
    }

    [Test]
    public async Task Options_WhenCloudIsAllowed_ShouldListTheCloudModelAfterTheLocalOnesAndSayItNeedsConsent()
    {
        await EnableAsync();
        OnInstance(TURBO);
        var provider = await OpenRouterAsync();
        OpenRouterIs(("openai/whisper-large-v3", "Whisper large-v3", "0.0000305556"));
        await AddOfferedAsync(provider.Id, "openai/whisper-large-v3");
        await OfferAsync(TURBO_REF, true);
        await AllowCloudAsync(true);

        var view = await OptionsAsync(Client);

        view.Models.Select(m => m.Where).ShouldBe(["server", "cloud"]);
        var cloud = view.Models[1];
        (cloud.Ref, cloud.Name, cloud.ProviderName, cloud.ProviderHost, cloud.NeedsConsent, cloud.IsDefault, cloud.PolicyUrl, cloud.PassesOn)
            .ShouldBe((Ref(provider.Id, "openai/whisper-large-v3"), "Whisper large-v3", "OpenRouter", "openrouter.ai", true, false, "https://openrouter.ai/privacy", true));
        cloud.DetailLabel.ShouldBe("About $0.11 an hour · 99 languages · through OpenRouter");
        cloud.Languages.ShouldBe(SpeechModelCatalog.Find(TURBO)!.Languages);
    }

    [Test]
    public async Task Options_ForACloudModelWithNoPriceOrKnownLanguages_ShouldSayManyLanguagesAndListNone()
    {
        await EnableAsync();
        var provider = await CustomAsync("Speech host", "https://api.openai.com/v1");
        await AddOfferedAsync(provider.Id, "gpt-transcribe");
        await AllowCloudAsync(true);

        var cloud = (await OptionsAsync(Client)).Models.ShouldHaveSingleItem();

        (cloud.DetailLabel, cloud.PolicyUrl, cloud.ProviderHost, cloud.PassesOn)
            .ShouldBe(("Many languages · through Speech host", "https://openai.com/policies/privacy-policy", "api.openai.com", false));
        cloud.Languages.ShouldBeEmpty();
    }

    [Test]
    public async Task Options_ForACloudModelOnACustomHost_ShouldNamePolicyNoPage()
    {
        await EnableAsync();
        var provider = await CustomAsync();
        await AddOfferedAsync(provider.Id, "whisper-1");
        await AllowCloudAsync(true);

        (await OptionsAsync(Client)).Models.ShouldHaveSingleItem().PolicyUrl.ShouldBeNull();
    }

    [Test]
    public async Task Options_WhenTheProviderOfACloudModelWasRemoved_ShouldNotListIt()
    {
        await EnableAsync();
        var provider = await CustomAsync();
        await AddOfferedAsync(provider.Id, "whisper-1");
        await AllowCloudAsync(true);
        await ChangeDbAsync(async db => (await db.LlmProviders.SingleAsync(p => p.Id == provider.Id)).DeletedAt = Clock.GetUtcNow());

        (await OptionsAsync(Client)).Models.ShouldBeEmpty();
    }

    [Test]
    public async Task Options_WhenTheProviderOfTheDefaultWasRemoved_ShouldNameTheLocalModelARecordingGets()
    {
        await EnableAsync();
        OnInstance(TURBO);
        var provider = await CustomAsync();
        await OfferAsync(TURBO_REF, true);
        await AddOfferedAsync(provider.Id, "whisper-1", isDefault: true);
        await AllowCloudAsync(true);
        using var person = ClientFor(await TestUsers.ApprovedAsync("options-provider-gone@example.test"));
        await person.PutAsJsonAsync($"{OPTIONS}/consent", new CloudSpeechConsentRequest(provider.Id));
        (await OptionsAsync(person)).DefaultRef.ShouldBe(Ref(provider.Id, "whisper-1"));
        await ChangeDbAsync(async db => (await db.LlmProviders.SingleAsync(p => p.Id == provider.Id)).DeletedAt = Clock.GetUtcNow());

        (await OptionsAsync(person)).DefaultRef.ShouldBe(TURBO_REF);
        (await ModelOfNewRecordingAsync(person, "options-provider-gone-1", Ref(provider.Id, "whisper-1"))).ShouldBe((TURBO_REF, SpeechModelChoice.NOT_OFFERED_NOTE));
    }

    [Test]
    public async Task Consent_ShouldFlipNeedsConsentForThatProviderAndThatPersonOnly()
    {
        await EnableAsync();
        var first = await CustomAsync("First host", "https://first.example.test/v1");
        var second = await CustomAsync("Second host", "https://second.example.test/v1");
        await AddOfferedAsync(first.Id, "whisper-1");
        await AddOfferedAsync(second.Id, "whisper-1");
        await AllowCloudAsync(true);
        using var person = ClientFor(await TestUsers.ApprovedAsync("options-consent-person@example.test"));
        using var other = ClientFor(await TestUsers.ApprovedAsync("options-consent-other@example.test"));

        var response = await person.PutAsJsonAsync($"{OPTIONS}/consent", new CloudSpeechConsentRequest(first.Id));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = (await response.Content.ReadFromJsonAsync<TranscriptionOptionsView>())!;
        NeedsOf(view).ShouldBe(Expect(first, false, second, true));
        NeedsOf(await OptionsAsync(person)).ShouldBe(Expect(first, false, second, true));
        NeedsOf(await OptionsAsync(other)).ShouldBe(Expect(first, true, second, true));
        (await ReadDbAsync(db => db.CloudSpeechConsents.CountAsync())).ShouldBe(1);
    }

    [Test]
    public async Task Consent_GivenTwiceOrAtTheSameTime_ShouldKeepOneRowAndAnswerTheView()
    {
        await EnableAsync();
        var provider = await CustomAsync();
        await AddOfferedAsync(provider.Id, "whisper-1");
        await AllowCloudAsync(true);
        using var person = ClientFor(await TestUsers.ApprovedAsync("options-consent-twice@example.test"));

        var responses = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => person.PutAsJsonAsync($"{OPTIONS}/consent", new CloudSpeechConsentRequest(provider.Id))));

        responses.ShouldAllBe(r => r.StatusCode == HttpStatusCode.OK);
        (await ReadDbAsync(db => db.CloudSpeechConsents.CountAsync())).ShouldBe(1);
    }

    [Test]
    public async Task Consent_ForAProviderThatIsNotThereOrIsALocalServer_ShouldAnswer404AndSaveNothing()
    {
        var local = await ProviderAsync(ProviderKind.Local, "http://localhost:11434/v1", "Home box");
        using var person = ClientFor(await TestUsers.ApprovedAsync("options-consent-unknown@example.test"));

        var responses = new[]
        {
            await person.PutAsJsonAsync($"{OPTIONS}/consent", new CloudSpeechConsentRequest(Guid.NewGuid())),
            await person.PutAsJsonAsync($"{OPTIONS}/consent", new CloudSpeechConsentRequest(Guid.Empty)),
            await person.PutAsJsonAsync($"{OPTIONS}/consent", new CloudSpeechConsentRequest(local.Id)),
        };

        responses.ShouldAllBe(r => r.StatusCode == HttpStatusCode.NotFound);
        (await ReadDbAsync(db => db.CloudSpeechConsents.CountAsync())).ShouldBe(0);
    }

    [Test]
    public async Task Options_ForAMemberAPersonWaitingAndNobody_ShouldAnswerTheMemberOnly()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("options-member@example.test"));

        using var waiting = ClientFor(await TestUsers.PendingAsync("options-waiting@example.test"));

        (await member.GetAsync(OPTIONS)).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await waiting.GetAsync(OPTIONS)).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await waiting.PutAsJsonAsync($"{OPTIONS}/consent", new CloudSpeechConsentRequest(Guid.NewGuid()))).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await AnonymousClient.GetAsync(OPTIONS)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await AnonymousClient.PutAsJsonAsync($"{OPTIONS}/consent", new CloudSpeechConsentRequest(Guid.NewGuid()))).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Options_WhenTheAdminsDefaultIsACloudModelThePersonHasNotAgreedTo_ShouldNameTheModelARecordingWouldGet()
    {
        await EnableAsync();
        OnInstance(TURBO);
        var provider = await CustomAsync();
        await OfferAsync(TURBO_REF, true);
        await AddOfferedAsync(provider.Id, "whisper-1", isDefault: true);
        await AllowCloudAsync(true);
        using var person = ClientFor(await TestUsers.ApprovedAsync("options-default-person@example.test"));

        var before = await OptionsAsync(person);

        before.DefaultRef.ShouldBe(TURBO_REF);
        before.Models.Where(m => m.IsDefault).Select(m => m.Ref).ShouldBe([TURBO_REF]);
        (await ModelOfNewRecordingAsync(person, "options-default-1", null)).ShouldBe((TURBO_REF, SpeechModelChoice.NOT_OFFERED_NOTE));

        await person.PutAsJsonAsync($"{OPTIONS}/consent", new CloudSpeechConsentRequest(provider.Id));

        var after = await OptionsAsync(person);
        after.DefaultRef.ShouldBe(Ref(provider.Id, "whisper-1"));
        after.Models.Where(m => m.IsDefault).Select(m => m.Ref).ShouldBe([Ref(provider.Id, "whisper-1")]);
        // A phone that asks for a cloud model that is gone gets what the options name; one that asks for a local model that is gone never does.
        (await ModelOfNewRecordingAsync(person, "options-default-2", Ref(Guid.NewGuid(), "no-longer-offered"))).ShouldBe((Ref(provider.Id, "whisper-1"), SpeechModelChoice.NOT_OFFERED_NOTE));
    }

    [Test]
    public async Task Options_WhenCloudIsTurnedOffAfterwards_ShouldNameTheLocalDefaultAgain()
    {
        await EnableAsync();
        OnInstance(TURBO);
        var provider = await CustomAsync();
        await OfferAsync(TURBO_REF, true);
        await AddOfferedAsync(provider.Id, "whisper-1", isDefault: true);
        await AllowCloudAsync(true);
        using var person = ClientFor(await TestUsers.ApprovedAsync("options-default-off@example.test"));
        await person.PutAsJsonAsync($"{OPTIONS}/consent", new CloudSpeechConsentRequest(provider.Id));
        await AllowCloudAsync(false);

        var view = await OptionsAsync(person);

        view.DefaultRef.ShouldBe(TURBO_REF);
        (await ModelOfNewRecordingAsync(person, "options-default-3", null)).ShouldBe((TURBO_REF, SpeechModelChoice.NOT_OFFERED_NOTE));
    }

    [Test]
    public async Task Options_WhenOnlyCloudModelsAreOfferedAndThePersonHasNotAgreed_ShouldListThemWithNoDefault()
    {
        await EnableAsync();
        var provider = await CustomAsync();
        await AddOfferedAsync(provider.Id, "whisper-1", isDefault: true);
        await AllowCloudAsync(true);
        using var person = ClientFor(await TestUsers.ApprovedAsync("options-only-cloud@example.test"));

        var view = await OptionsAsync(person);

        (view.Shown, view.DefaultRef).ShouldBe((true, null));
        view.Models.ShouldHaveSingleItem().NeedsConsent.ShouldBeTrue();
        (await person.PostAsJsonAsync("/api/recordings", Request("options-only-cloud-1", Ref(provider.Id, "whisper-1")))).StatusCode.ShouldBe(HttpStatusCode.Conflict);
    }

    [Test]
    public async Task Consent_ThenCreateWithTheCloudModel_ShouldKeepTheModelThePersonPicked()
    {
        await EnableAsync();
        OnInstance(TURBO);
        var provider = await CustomAsync();
        await OfferAsync(TURBO_REF, true);
        await DefaultAsync(TURBO_REF);
        await AddOfferedAsync(provider.Id, "whisper-1");
        await AllowCloudAsync(true);
        using var person = ClientFor(await TestUsers.ApprovedAsync("options-consent-create@example.test"));
        var cloud = Ref(provider.Id, "whisper-1");

        (await ModelOfNewRecordingAsync(person, "options-consent-create-1", cloud)).Model.ShouldBe(TURBO_REF);
        await person.PutAsJsonAsync($"{OPTIONS}/consent", new CloudSpeechConsentRequest(provider.Id));

        (await ModelOfNewRecordingAsync(person, "options-consent-create-2", cloud)).ShouldBe((cloud, null));
    }

    [Test]
    public async Task Options_WhenTheProviderFromTheEnvironmentGoes_ShouldStopOfferingItsModelAndChoosingIt()
    {
        var configuration = Factory.Services.GetRequiredService<IConfiguration>();
        await EnableAsync();
        OnInstance(TURBO);
        await OfferAsync(TURBO_REF, true);
        await AllowCloudAsync(true);
        using var person = ClientFor(await TestUsers.ApprovedAsync("options-environment@example.test"));
        configuration[LlmSetup.BASE_URL_KEY] = CUSTOM_BASE;
        try
        {
            await AddOfferedAsync(LlmProviders.ENVIRONMENT_ID, "whisper-1", isDefault: true);
            (await person.PutAsJsonAsync($"{OPTIONS}/consent", new CloudSpeechConsentRequest(LlmProviders.ENVIRONMENT_ID))).EnsureSuccessStatusCode();
            (await OptionsAsync(person)).DefaultRef.ShouldBe(Ref(LlmProviders.ENVIRONMENT_ID, "whisper-1"));
        }
        finally
        {
            configuration[LlmSetup.BASE_URL_KEY] = null;
        }

        var view = await OptionsAsync(person);

        (view.DefaultRef, view.Models.Count).ShouldBe((TURBO_REF, 1));
    }

    private Task EnableAsync() => Client.PutAsJsonAsync($"{ROUTE}/enabled", new SetTranscriptionEnabledRequest(true));

    private static async Task<TranscriptionOptionsView> OptionsAsync(HttpClient client)
    {
        var response = await client.GetAsync(OPTIONS);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<TranscriptionOptionsView>())!;
    }

    private static string[] Expect(LlmProvider first, bool firstNeeds, LlmProvider second, bool secondNeeds)
        => [.. new[] { (Ref(first.Id, "whisper-1"), firstNeeds), (Ref(second.Id, "whisper-1"), secondNeeds) }.OrderBy(p => p.Item1, StringComparer.Ordinal).Select(p => $"{p.Item1} {p.Item2}")];

    private static string[] NeedsOf(TranscriptionOptionsView view)
        => [.. view.Models.Where(m => m.Where == "cloud").OrderBy(m => m.Ref, StringComparer.Ordinal).Select(m => $"{m.Ref} {m.NeedsConsent}")];

    private static CreateRecordingRequest Request(string key, string? model) => new(
        "mic", "Phone mic", key, "Planning", new DateTimeOffset(2026, 12, 5, 7, 15, 0, TimeSpan.Zero), 60_000, "Pixel 9", null, null, [],
        TranscribeOn: new TranscribeOnInput("server", model ?? UNOFFERED_REF));

    // The model a recording made now gets, and the note on it, read back from what the server saved.
    private async Task<(string Model, string? Note)> ModelOfNewRecordingAsync(HttpClient client, string key, string? model)
    {
        var response = await client.PostAsJsonAsync("/api/recordings", Request(key, model));
        response.EnsureSuccessStatusCode();
        var id = (await response.Content.ReadFromJsonAsync<CreateRecordingResponse>())!.Id;
        return await ReadDbAsync(async db =>
        {
            var row = await db.Recordings.AsNoTracking().SingleAsync(r => r.Id == id);
            return (row.TranscribeModel!, row.TranscribeModelNote);
        });
    }
}
