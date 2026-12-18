using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Transcription;
using ScribeWorks.WebApi.Features.Transcription.Contracts;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Features.Transcription.Jobs;
using ScribeWorks.WebApi.Features.Transcription.Requests;
using ScribeWorks.WebApi.Tests.Transcription.Cloud;
using ScribeWorks.WebApi.Tests.Transcription.Fakes;

namespace ScribeWorks.WebApi.Tests.Transcription.Journey;

// The server journey, the way a phone and an admin go through it: the HTTP API and the real job runner, with only the sockets to the
// providers and Hugging Face and the native engine stubbed. A refusal is proved by the stubbed provider socket seeing no request.
[TestFixture]
public class ServerTranscriptionJourneyTests : ServerJourneyFixture
{
    private static readonly string[] SCRIPT = ["Welcome to the weekly planning.", "The release moves to Friday.", "Maya owns the migration.", "Let's close with the open questions."];

    [Test]
    public async Task LocalModel_OfferedByTheAdmin_ShouldBeTranscribedOnTheServerAndTheRestShouldFollowTheLines()
    {
        await OfferTurboAsync();
        using var phone = await MemberAsync("journey-local");
        var options = await OptionsAsync(phone);
        (options.Shown, options.DefaultRef).ShouldBe((true, TURBO_REF));
        options.Models.Select(m => (m.Ref, m.Where, m.IsDefault)).ShouldBe([(TURBO_REF, "server", true)]);
        Transcribers.Script(SCRIPT);
        Transcribers.Hold();

        var id = await CreatedAsync(phone, "journey-local-1", TURBO_REF);
        (await StatusAsync(phone, id))["state"]!.GetValue<string>().ShouldBe("waiting_audio");
        await UploadAsync(phone, id);
        await Within.SecondsAsync(Transcribers.WhenHeld);

        // The engine is working: nothing that needs the lines has happened.
        var running = await StatusAsync(phone, id);
        running["state"]!.GetValue<string>().ShouldBe("running");
        (await LinesAsync(phone, id)).ShouldBeEmpty();
        await WaitAsync(async () => Jobs.Events.Any(e => e.Type == EventTypes.RECORDING_UPLOADED && e.RecordingId == id));
        Jobs.Events.ShouldNotContain(e => e.Type == EventTypes.TRANSCRIPT_READY);
        Jobs.Summaries.ShouldBeEmpty();
        Jobs.Cleanups.ShouldBeEmpty();
        (await ReadSpeakersAsync(id)).State.ShouldBe(SpeakersState.None);

        Transcribers.Release();
        await WaitForDoneAsync(id);

        var done = await StatusAsync(phone, id);
        (done["state"]!.GetValue<string>(), done["whereLabel"]!.GetValue<string>()).ShouldBe(("done", "Transcribed on the server · Whisper large-v3-turbo · int8"));
        (await LinesAsync(phone, id)).ShouldBe(SCRIPT.Take(PhraseCount));
        await WaitForSpeakersAsync(id);
        await WaitAsync(async () => Jobs.Summaries.Count == 1);
        Jobs.Events.Count(e => e.Type == EventTypes.TRANSCRIPT_READY && e.RecordingId == id).ShouldBe(1);
        var usage = (await UsageOfAsync(id)).ShouldHaveSingleItem();
        (usage.Task, usage.Where, usage.ProviderId, usage.CostSource, usage.InputTokens, usage.OutputTokens)
            .ShouldBe((LlmTask.Transcription, ModelWhere.Local, TranscriptionUsage.SERVER_PROVIDER_ID, CostSource.Free, 0, 0));
        usage.AudioMs.ShouldNotBeNull().ShouldBeGreaterThan(0);
        Transcribers.Opened.Select(m => m.ToString()).ShouldBe([TURBO_REF]);
        Speech.Seen.ShouldBeEmpty();
    }

    [Test]
    public async Task OfferingAModelThatIsNotDownloaded_ShouldBeRefusedAndAFailedDownloadShouldLeaveItNotDownloaded()
    {
        await TurnOnAsync();

        (await Client.PostAsync($"{ROUTE}/local/{TURBO}/download", null)).StatusCode.ShouldBe(HttpStatusCode.Accepted);
        var firstFile = Features.Transcription.Models.SpeechModelCatalog.Find(TURBO)!.Files[0].Url;
        await WaitAsync(async () => HuggingFace.Requests(firstFile) > 0 && (await AdminPageAsync()).LocalModels.Single(m => m.Id == TURBO).Place == "not_downloaded");
        var offer = await AdminPutAsync("offer", new OfferSpeechModelRequest(TURBO_REF, true));

        offer.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ErrorOfAsync(offer)).ShouldBe("not_downloaded");
        using var phone = await MemberAsync("journey-nodl");
        (await OptionsAsync(phone)).Shown.ShouldBeFalse();
        (await CreateForServerAsync(phone, "journey-nodl-1", TURBO_REF)).StatusCode.ShouldBe(HttpStatusCode.Conflict);
    }

    [Test]
    public async Task FailingTwice_ShouldEndFailedWithTryAgain_AndTryAgainShouldTranscribeIt()
    {
        await OfferTurboAsync();
        using var phone = await MemberAsync("journey-fail");
        Transcribers.ScriptFailure(new TranscriptionFailedException("the model ran out of memory.", retryable: true));

        var id = await RecordedAsync(phone, "journey-fail-1", TURBO_REF);
        // The first failure puts it back in the queue for later; the second ends it.
        await AdvanceUntilAsync(TimeSpan.FromSeconds(10), async () => (await ReadAsync(id)).TranscribeState == TranscribeState.Failed);

        var failed = await StatusAsync(phone, id);
        (failed["state"]!.GetValue<string>(), failed["canRetry"]!.GetValue<bool>()).ShouldBe(("failed", true));
        failed["errorLabel"]!.GetValue<string>().ShouldBe($"{TranscriptionJobRunner.FAILURE_PREFIX}the model ran out of memory.");
        (await ReadAsync(id)).TranscribeAttempts.ShouldBe(2);
        (await LinesAsync(phone, id)).ShouldBeEmpty();
        Jobs.Summaries.ShouldBeEmpty();
        Jobs.Events.ShouldNotContain(e => e.Type == EventTypes.TRANSCRIPT_READY);
        (await UsageOfAsync(id)).ShouldBeEmpty();
        (await ReadSpeakersAsync(id)).State.ShouldBe(SpeakersState.None);

        // The script counts every phrase the engine was given, the failed ones too, so the second run starts it again.
        Transcribers.Reset();
        Transcribers.Script(SCRIPT);
        var again = await phone.PostAsJsonAsync($"/api/recordings/{id}/transcription", new TranscribeOnServerRequest(null));
        again.StatusCode.ShouldBe(HttpStatusCode.Accepted);
        await WaitForDoneAsync(id);

        (await LinesAsync(phone, id)).ShouldBe(SCRIPT.Take(PhraseCount));
        (await StatusAsync(phone, id))["state"]!.GetValue<string>().ShouldBe("done");
        Jobs.Events.Count(e => e.Type == EventTypes.TRANSCRIPT_READY && e.RecordingId == id).ShouldBe(1);
        (await UsageOfAsync(id)).Count.ShouldBe(1);
        await WaitForSpeakersAsync(id);
    }

    [Test]
    public async Task CloudModel_OfferedAndAgreedTo_ShouldSendPhrasesToTheProviderAndWriteACloudUsageRow()
    {
        await OfferTurboAsync();
        var (providerId, cloudRef) = await OfferCloudAsync();
        using var phone = await MemberAsync("journey-cloud");
        var before = await OptionsAsync(phone);
        before.Models.Single(m => m.Ref == cloudRef).NeedsConsent.ShouldBeTrue();
        Speech.Respond = n => SpeechHandler.Json(HttpStatusCode.OK, $$"""{"text":"Cloud line {{n}}."}""");

        // Before the person agreed, a cloud pick is replaced by the server default, and the provider hears nothing.
        var refused = await RecordedAsync(phone, "journey-cloud-0", cloudRef);
        (await ReadAsync(refused)).TranscribeModel.ShouldBe(TURBO_REF);
        await WaitForDoneAsync(refused);
        Speech.Seen.ShouldBeEmpty();

        (await phone.PutAsJsonAsync("/api/settings/transcription/consent", new CloudSpeechConsentRequest(providerId))).EnsureSuccessStatusCode();
        (await OptionsAsync(phone)).Models.Single(m => m.Ref == cloudRef).NeedsConsent.ShouldBeFalse();
        var id = await RecordedAsync(phone, "journey-cloud-1", cloudRef);
        await WaitForDoneAsync(id);

        // Whisper models get the phone's thin-phrase retry, which splits a phrase and sends the parts too.
        Speech.Seen.Count.ShouldBeGreaterThanOrEqualTo(PhraseCount);
        Speech.Seen.ShouldAllBe(r => r.Uri.ToString() == $"{PROVIDER_BASE}/audio/transcriptions" && r.Authorization == $"Bearer {KEY}" && r.Field("model") == CLOUD_MODEL);
        (await LinesAsync(phone, id)).ShouldAllBe(line => line.StartsWith("Cloud line "));
        (await StatusAsync(phone, id))["whereLabel"]!.GetValue<string>().ShouldStartWith("Transcribed on the server");
        var usage = (await UsageOfAsync(id)).ShouldHaveSingleItem();
        (usage.Task, usage.Where, usage.ProviderId, usage.ProviderName).ShouldBe((LlmTask.Transcription, ModelWhere.Cloud, providerId, "Speech host"));
        usage.AudioMs.ShouldNotBeNull().ShouldBeGreaterThan(0);
        Transcribers.Opened.Select(m => m.ToString()).ShouldBe([TURBO_REF]);
    }

    [Test]
    public async Task CloudModel_WhileCloudSpeechIsOff_ShouldNeverReachTheProvider()
    {
        await OfferTurboAsync();
        var (providerId, cloudRef) = await OfferCloudAsync(allowed: false);
        using var phone = await MemberAsync("journey-cloudoff");
        await ConsentAsync(phone, providerId);
        (await OptionsAsync(phone)).Models.ShouldAllBe(m => m.Where == "server");

        var id = await RecordedAsync(phone, "journey-cloudoff-1", cloudRef);
        await WaitForDoneAsync(id);

        var row = await ReadAsync(id);
        (row.TranscribeModel, row.TranscribeModelNote).ShouldBe((TURBO_REF, SpeechModelChoice.CLOUD_OFF_NOTE));
        Speech.Seen.ShouldBeEmpty();
    }

    [Test]
    public async Task CloudModel_ForAPersonWhoDidNotAgree_ShouldNeverReachTheProvider()
    {
        await OfferTurboAsync();
        var (_, cloudRef) = await OfferCloudAsync();
        using var phone = await MemberAsync("journey-noconsent");

        var id = await RecordedAsync(phone, "journey-noconsent-1", cloudRef);
        await WaitForDoneAsync(id);

        var row = await ReadAsync(id);
        (row.TranscribeModel, row.TranscribeModelNote).ShouldBe((TURBO_REF, SpeechModelChoice.NO_CONSENT_NOTE));
        Speech.Seen.ShouldBeEmpty();
    }

    [Test]
    public async Task QueuedCloudRecording_WhenTheAdminTurnsCloudSpeechOffBeforeItRuns_ShouldFailWithoutReachingTheProvider()
    {
        await OfferTurboAsync();
        var (providerId, cloudRef) = await OfferCloudAsync();
        using var phone = await MemberAsync("journey-late-off");
        await ConsentAsync(phone, providerId);
        Transcribers.Hold();
        var first = await RecordedAsync(phone, "journey-late-1", TURBO_REF);
        await Within.SecondsAsync(Transcribers.WhenHeld);
        var queued = await RecordedAsync(phone, "journey-late-2", cloudRef);
        (await StatusAsync(phone, queued))["state"]!.GetValue<string>().ShouldBe("queued");

        (await AdminPutAsync("cloud-allowed", new SetCloudSpeechAllowedRequest(false))).EnsureSuccessStatusCode();
        Transcribers.Release();
        await WaitForDoneAsync(first);
        await AdvanceUntilAsync(TimeSpan.FromSeconds(10), async () => (await ReadAsync(queued)).TranscribeState == TranscribeState.Failed);

        Speech.Seen.ShouldBeEmpty();
        // The model that could not be opened was not swapped for a local one.
        Transcribers.Opened.Select(m => m.ToString()).ShouldBe([TURBO_REF]);
        (await LinesAsync(phone, queued)).ShouldBeEmpty();
        (await UsageOfAsync(queued)).ShouldBeEmpty();
    }

    [Test]
    public async Task LocalModelThatCantBeOpened_ShouldFailAndNeverFallBackToACloudModel()
    {
        await OfferTurboAsync();
        var (providerId, cloudRef) = await OfferCloudAsync();
        (await AdminPutAsync("default", new SetDefaultSpeechModelRequest(cloudRef))).EnsureSuccessStatusCode();
        using var phone = await MemberAsync("journey-nofallback");
        await ConsentAsync(phone, providerId);
        Transcribers.ScriptUnavailable("the model files are damaged");

        var id = await RecordedAsync(phone, "journey-nofallback-1", TURBO_REF);
        await AdvanceUntilAsync(TimeSpan.FromSeconds(10), async () => (await ReadAsync(id)).TranscribeState == TranscribeState.Failed);

        (await StatusAsync(phone, id))["errorLabel"]!.GetValue<string>().ShouldBe(TranscriptionJobRunner.FAILURE_PREFIX + TranscriptionJobRunner.UNAVAILABLE_REASON);
        Speech.Seen.ShouldBeEmpty();
        (await UsageOfAsync(id)).ShouldBeEmpty();
    }

    [Test]
    public async Task LocalModelTakenOffTheMenu_WhenTheCloudModelIsTheDefault_TryAgainShouldStayOnTheServer()
    {
        await OfferTurboAsync();
        var (providerId, cloudRef) = await OfferCloudAsync();
        using var phone = await MemberAsync("journey-gone");
        await ConsentAsync(phone, providerId);
        Transcribers.ScriptUnavailable("the model files are damaged");
        var id = await RecordedAsync(phone, "journey-gone-1", TURBO_REF);
        await AdvanceUntilAsync(TimeSpan.FromSeconds(10), async () => (await ReadAsync(id)).TranscribeState == TranscribeState.Failed);

        // The admin offers a second local model, stops offering the first and makes the cloud model the default.
        var other = Features.Transcription.Models.SpeechModelCatalog.All.Single(m => m.Id == "cohere-transcribe-v1-int8");
        await QueryAsync(async db =>
        {
            db.SpeechModelOffers.Add(new SpeechModelOffer { Ref = "local/" + other.Id, IsCloud = false, ModelId = other.Id, Label = other.Name, Offered = true, AddedAt = Clock.GetUtcNow() });
            await db.SaveChangesAsync();
            return 0;
        });
        (await AdminPutAsync("default", new SetDefaultSpeechModelRequest(cloudRef))).EnsureSuccessStatusCode();
        (await AdminPutAsync("offer", new OfferSpeechModelRequest(TURBO_REF, false))).EnsureSuccessStatusCode();
        Transcribers.Script(SCRIPT);

        (await phone.PostAsJsonAsync($"/api/recordings/{id}/transcription", new TranscribeOnServerRequest(null))).StatusCode.ShouldBe(HttpStatusCode.Accepted);
        await WaitForDoneAsync(id);

        (await ReadAsync(id)).TranscribeModel.ShouldBe("local/" + other.Id);
        Speech.Seen.ShouldBeEmpty();
        Transcribers.Opened.Select(m => m.ToString()).ShouldContain("local/" + other.Id);
    }

    [Test]
    public async Task SwitchingServerTranscriptionOff_ShouldRefuseNewRecordingsAndLetQueuedOnesFinish()
    {
        await OfferTurboAsync();
        using var phone = await MemberAsync("journey-off");
        Transcribers.Script(SCRIPT);
        Transcribers.Hold();
        var running = await RecordedAsync(phone, "journey-off-1", TURBO_REF);
        await Within.SecondsAsync(Transcribers.WhenHeld);
        var queued = await RecordedAsync(phone, "journey-off-2", TURBO_REF);
        (await StatusAsync(phone, queued))["state"]!.GetValue<string>().ShouldBe("queued");

        await TurnOnAsync(false);

        var refused = await CreateForServerAsync(phone, "journey-off-3", TURBO_REF);
        refused.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ErrorOfAsync(refused)).ShouldBe(SpeechModelChoice.OFF);
        var options = await OptionsAsync(phone);
        options.Shown.ShouldBeFalse();
        options.Models.ShouldBeEmpty();
        Transcribers.Release();
        await WaitForDoneAsync(running);
        await WaitForDoneAsync(queued);
        (await LinesAsync(phone, queued)).ShouldNotBeEmpty();
        Speech.Seen.ShouldBeEmpty();
    }

    private static async Task ConsentAsync(HttpClient phone, Guid providerId)
        => (await phone.PutAsJsonAsync("/api/settings/transcription/consent", new CloudSpeechConsentRequest(providerId))).EnsureSuccessStatusCode();
}
