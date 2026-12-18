using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Transcription.Admin;
using ScribeWorks.WebApi.Features.Transcription.Contracts;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Tests.Live.Journeys;
using ScribeWorks.WebApi.Tests.Speakers;

namespace ScribeWorks.WebApi.Tests.Transcription.Admin;

// Settings › Transcription, the local side: the switch, downloads, offers, the default and removing a model.
[TestFixture]
public class LocalAdminTests : LocalAdminFixture
{
    [Test]
    public async Task EveryRoute_WhenNotAdmin_ShouldAnswer403AndChangeNothing()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("local-admin-member@example.test"));
        OnInstance(TURBO);

        var responses = new[]
        {
            await member.GetAsync(ROUTE),
            await member.PutAsJsonAsync($"{ROUTE}/enabled", new SetTranscriptionEnabledRequest(true)),
            await member.PostAsync($"{ROUTE}/local/{TURBO}/download", null),
            await member.DeleteAsync($"{ROUTE}/local/{TURBO}"),
            await member.PutAsJsonAsync($"{ROUTE}/offer", new OfferSpeechModelRequest("local/" + TURBO, true)),
            await member.PutAsJsonAsync($"{ROUTE}/default", new SetDefaultSpeechModelRequest("local/" + TURBO)),
        };

        responses.ShouldAllBe(r => r.StatusCode == HttpStatusCode.Forbidden);
        Downloads.Started.ShouldBeEmpty();
        ModelFiles.Removed.ShouldBeEmpty();
        (await OffersAsync()).ShouldBeEmpty();
        (await PageAsync()).Enabled.ShouldBeFalse();
    }

    [Test]
    public async Task EveryRoute_WhenSignedOut_ShouldAnswer401()
    {
        var responses = new[]
        {
            await AnonymousClient.GetAsync(ROUTE),
            await AnonymousClient.PutAsJsonAsync($"{ROUTE}/enabled", new SetTranscriptionEnabledRequest(true)),
            await AnonymousClient.PostAsync($"{ROUTE}/local/{TURBO}/download", null),
            await AnonymousClient.DeleteAsync($"{ROUTE}/local/{TURBO}"),
            await AnonymousClient.PutAsJsonAsync($"{ROUTE}/offer", new OfferSpeechModelRequest("local/" + TURBO, true)),
            await AnonymousClient.PutAsJsonAsync($"{ROUTE}/default", new SetDefaultSpeechModelRequest("local/" + TURBO)),
        };

        responses.ShouldAllBe(r => r.StatusCode == HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Enabled_WhenSwitched_ShouldTurnOnAndOffAndStampTheChange()
    {
        var on = await Client.PutAsJsonAsync($"{ROUTE}/enabled", new SetTranscriptionEnabledRequest(true));

        on.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await on.Content.ReadFromJsonAsync<TranscriptionAdminView>())!.Enabled.ShouldBeTrue();
        var stamped = await ReadDbAsync(db => db.ServerSettings.AsNoTracking().Select(s => s.ServerTranscriptionChangedAt).SingleAsync());
        stamped.ShouldBe(Clock.GetUtcNow());

        var off = await Client.PutAsJsonAsync($"{ROUTE}/enabled", new SetTranscriptionEnabledRequest(false));

        (await off.Content.ReadFromJsonAsync<TranscriptionAdminView>())!.Enabled.ShouldBeFalse();
        (await ReadDbAsync(db => db.ServerSettings.AsNoTracking().Select(s => s.ServerTranscriptionEnabled).SingleAsync())).ShouldBeFalse();
    }

    [Test]
    public async Task Page_WhenFresh_ShouldListEveryCatalogModelWithItsLabels()
    {
        var page = await PageAsync();

        page.LocalModels.Select(m => m.Id).ShouldBe([TURBO, COHERE, PARAKEET, "whisper-large-v3-int8"]);
        var turbo = page.LocalModels[0];
        turbo.Ref.ShouldBe("local/" + TURBO);
        turbo.NeedsLabel.ShouldBe("2.5 GB");
        turbo.Place.ShouldBe("not_downloaded");
        turbo.Offered.ShouldBeFalse();
        turbo.CanOffer.ShouldBeTrue();
        page.LocalModels[1].NeedsLabel.ShouldBe("4 GB");
        page.StorageLabel.ShouldBe("This instance only");
        page.InstancesLabel.ShouldBeNull();
        page.MemoryLabel.ShouldBe("Memory limit unknown");
        page.DefaultRef.ShouldBeNull();
    }

    [Test]
    public async Task Download_WhenStarted_ShouldAnswer202WhileItRunsThenShowOnInstance()
    {
        var response = await Client.PostAsync($"{ROUTE}/local/{COHERE}/download", null);

        // The answer came back while the download is still held: a request never waits for one.
        response.StatusCode.ShouldBe(HttpStatusCode.Accepted);
        Downloads.Started.ShouldBe([COHERE]);
        var running = (await response.Content.ReadFromJsonAsync<TranscriptionAdminView>())!.LocalModels.Single(m => m.Id == COHERE);
        running.Place.ShouldBe("downloading");
        running.ProgressPct.ShouldBe(40);
        running.CanOffer.ShouldBeFalse();
        ModelFiles.Ensured.ShouldBeEmpty();

        await Downloads.FinishAsync(COHERE);

        var done = (await PageAsync()).LocalModels.Single(m => m.Id == COHERE);
        done.Place.ShouldBe("on_instance");
        done.ProgressPct.ShouldBeNull();
        ModelFiles.Ensured.ShouldBe([COHERE]);
    }

    [Test]
    public async Task Download_WhenAlreadyOnInstance_ShouldNotStartAnother()
    {
        OnInstance(TURBO);

        (await Client.PostAsync($"{ROUTE}/local/{TURBO}/download", null)).StatusCode.ShouldBe(HttpStatusCode.Accepted);

        Downloads.Started.ShouldBeEmpty();
    }

    [Test]
    public async Task Download_WhenUnknownModel_ShouldAnswer404()
    {
        (await Client.PostAsync($"{ROUTE}/local/no-such-model/download", null)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Offer_WhenNotDownloaded_ShouldAnswer409NotDownloaded()
    {
        var response = await OfferAsync("local/" + TURBO, true);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ErrorOfAsync(response)).ShouldBe("not_downloaded");
        (await OffersAsync()).ShouldBeEmpty();
    }

    [Test]
    public async Task Offer_WhenOnInstanceOrInBucket_ShouldUpsertTheRowAndShowIt()
    {
        OnInstance(TURBO);
        ModelFiles.SetPlace(PARAKEET, Features.Transcription.Files.ModelPlace.InBucket);

        (await OfferAsync("local/" + TURBO, true)).EnsureSuccessStatusCode();
        var page = await (await OfferAsync("local/" + PARAKEET, true)).Content.ReadFromJsonAsync<TranscriptionAdminView>();

        page!.LocalModels.Where(m => m.Offered).Select(m => m.Id).ShouldBe([TURBO, PARAKEET]);
        var rows = await OffersAsync();
        rows.ShouldAllBe(o => !o.IsCloud && o.Offered && o.DeletedAt == null && o.ProviderId == null);
        rows.Select(o => o.Ref).ShouldBe(["local/" + PARAKEET, "local/" + TURBO]);
        rows.Single(o => o.ModelId == TURBO).Label.ShouldBe("Whisper large-v3-turbo · int8");
        // Offering again changes nothing and adds no row.
        (await OfferAsync("local/" + TURBO, true)).EnsureSuccessStatusCode();
        (await OffersAsync()).Count.ShouldBe(2);
    }

    [Test]
    public async Task Offer_WhenGreyedOnASmallServer_ShouldAnswer409TooBigEvenWithTheFilesThere()
    {
        Memory.Set(GB_1_5);
        OnInstance(COHERE, PARAKEET);

        var page = await PageAsync();
        var cohere = page.LocalModels.Single(m => m.Id == COHERE);
        cohere.CanOffer.ShouldBeFalse();
        cohere.GreyedReason.ShouldBe("Needs 4 GB of memory; this server has 1.5 GB");
        page.MemoryLabel.ShouldBe("1.5 GB on this server");
        page.LocalModels.Single(m => m.Id == PARAKEET).GreyedReason.ShouldBeNull();

        var response = await OfferAsync("local/" + COHERE, true);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ErrorOfAsync(response)).ShouldBe("too_big");
        (await OfferAsync("local/" + PARAKEET, true)).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Offer_WhenUnknownModel_ShouldAnswer404()
    {
        (await OfferAsync("local/no-such-model", true)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await OfferAsync("local/no-such-model", false)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await OfferAsync("nonsense", true)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await OfferAsync(CloudRef, true)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Default_WhenNotOffered_ShouldAnswer409AndSetNothing()
    {
        OnInstance(TURBO);

        var unknown = await DefaultAsync("local/" + TURBO);
        await AddCloudOfferAsync(offered: false);
        var notOffered = await DefaultAsync(CloudRef);

        unknown.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ErrorOfAsync(unknown)).ShouldBe("not_offered");
        notOffered.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await OffersAsync()).ShouldAllBe(o => !o.IsDefault);
    }

    [Test]
    public async Task Default_WhenOffered_ShouldShowAsTheDefaultRef()
    {
        OnInstance(TURBO);
        (await OfferAsync("local/" + TURBO, true)).EnsureSuccessStatusCode();

        var page = await (await DefaultAsync("local/" + TURBO)).Content.ReadFromJsonAsync<TranscriptionAdminView>();

        page!.DefaultRef.ShouldBe("local/" + TURBO);
        page.LocalModels[0].IsDefault.ShouldBeTrue();
    }

    [Test]
    public async Task Default_WhenMovedBetweenLocalAndCloud_ShouldKeepExactlyOneDefault()
    {
        OnInstance(TURBO, PARAKEET);
        await AddCloudOfferAsync();
        (await OfferAsync("local/" + TURBO, true)).EnsureSuccessStatusCode();
        (await OfferAsync("local/" + PARAKEET, true)).EnsureSuccessStatusCode();
        (await OfferAsync(CloudRef, true)).EnsureSuccessStatusCode();

        (await DefaultAsync("local/" + TURBO)).EnsureSuccessStatusCode();
        (await DefaultAsync(CloudRef)).EnsureSuccessStatusCode();
        (await OffersAsync()).Where(o => o.IsDefault).Select(o => o.Ref).ShouldBe([CloudRef]);

        (await DefaultAsync("local/" + PARAKEET)).EnsureSuccessStatusCode();
        (await OffersAsync()).Where(o => o.IsDefault).Select(o => o.Ref).ShouldBe(["local/" + PARAKEET]);
        (await PageAsync()).DefaultRef.ShouldBe("local/" + PARAKEET);
    }

    [Test]
    public async Task Offer_WhenCloudRowOfferedAndUnoffered_ShouldChangeItAndClearItsDefault()
    {
        await AddCloudOfferAsync();

        (await OfferAsync(CloudRef, true)).EnsureSuccessStatusCode();
        (await DefaultAsync(CloudRef)).EnsureSuccessStatusCode();
        (await OffersAsync()).Single().ShouldSatisfyAllConditions(o => o.Offered.ShouldBeTrue(), o => o.IsDefault.ShouldBeTrue());

        (await OfferAsync(CloudRef, false)).EnsureSuccessStatusCode();

        var row = (await OffersAsync()).Single();
        row.Offered.ShouldBeFalse();
        row.IsDefault.ShouldBeFalse();
        row.DeletedAt.ShouldBeNull();
        (await PageAsync()).DefaultRef.ShouldBeNull();
    }

    [Test]
    public async Task Offer_WhenDefaultLocalIsUnoffered_ShouldClearTheDefault()
    {
        OnInstance(TURBO);
        (await OfferAsync("local/" + TURBO, true)).EnsureSuccessStatusCode();
        (await DefaultAsync("local/" + TURBO)).EnsureSuccessStatusCode();

        (await OfferAsync("local/" + TURBO, false)).EnsureSuccessStatusCode();

        (await OffersAsync()).Single().ShouldSatisfyAllConditions(o => o.Offered.ShouldBeFalse(), o => o.IsDefault.ShouldBeFalse());
        (await PageAsync()).DefaultRef.ShouldBeNull();
    }

    [Test]
    public async Task Remove_WhenOffered_ShouldRemoveTheFilesAndUnofferAndClearTheDefault()
    {
        OnInstance(TURBO);
        (await OfferAsync("local/" + TURBO, true)).EnsureSuccessStatusCode();
        (await DefaultAsync("local/" + TURBO)).EnsureSuccessStatusCode();

        var response = await Client.DeleteAsync($"{ROUTE}/local/{TURBO}");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ModelFiles.Removed.ShouldBe([TURBO]);
        var page = (await response.Content.ReadFromJsonAsync<TranscriptionAdminView>())!;
        page.LocalModels[0].Place.ShouldBe("not_downloaded");
        page.LocalModels[0].Offered.ShouldBeFalse();
        page.DefaultRef.ShouldBeNull();
        (await OffersAsync()).Single().ShouldSatisfyAllConditions(o => o.Offered.ShouldBeFalse(), o => o.IsDefault.ShouldBeFalse());
    }

    [Test]
    public async Task Remove_WhenAJobRunsIt_ShouldAnswer409ModelInUseAndKeepTheOffer()
    {
        OnInstance(TURBO);
        (await OfferAsync("local/" + TURBO, true)).EnsureSuccessStatusCode();
        ModelFiles.MarkInUse(TURBO);

        var response = await Client.DeleteAsync($"{ROUTE}/local/{TURBO}");

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ErrorOfAsync(response)).ShouldBe("model_in_use");
        (await OffersAsync()).Single().Offered.ShouldBeTrue();
        (await PageAsync()).LocalModels[0].Place.ShouldBe("on_instance");
    }

    [Test]
    public async Task Remove_WhileItDownloads_ShouldAnswer409AtOnceAndLetTheDownloadGoOn()
    {
        (await Client.PostAsync($"{ROUTE}/local/{TURBO}/download", null)).EnsureSuccessStatusCode();

        var response = await Client.DeleteAsync($"{ROUTE}/local/{TURBO}");

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ErrorOfAsync(response)).ShouldBe("model_in_use");
        ModelFiles.Removed.ShouldBeEmpty();
        (await PageAsync()).LocalModels[0].Place.ShouldBe("downloading");
    }

    [Test]
    public async Task Remove_WhenUnknownModel_ShouldAnswer404()
    {
        (await Client.DeleteAsync($"{ROUTE}/local/no-such-model")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Offer_WhenAnotherAdminOffersTheSameModelFirst_ShouldLeaveOneOfferedRow()
    {
        OnInstance(TURBO);
        using var scope = Factory.Services.CreateScope();
        // The memory is read after the row was looked up and before the new one is saved.
        var admin = ActivatorUtilities.CreateInstance<TranscriptionAdmin>(scope.ServiceProvider, new LocalHookedMemory(OfferTurboElsewhere));

        await admin.OfferAsync("local/" + TURBO, true);

        (await OffersAsync()).Single().Offered.ShouldBeTrue();
    }

    [Test]
    public async Task EveryChange_WhenTheLiveMessageCannotBeSent_ShouldStillBeSaved()
    {
        OnInstance(TURBO);
        using var scope = Factory.Services.CreateScope();
        var admin = ActivatorUtilities.CreateInstance<TranscriptionAdmin>(scope.ServiceProvider, new ThrowingLiveEvents());

        await admin.SetEnabledAsync(true);
        await admin.OfferAsync("local/" + TURBO, true);
        await admin.SetDefaultAsync("local/" + TURBO);

        var page = await PageAsync();
        page.Enabled.ShouldBeTrue();
        page.DefaultRef.ShouldBe("local/" + TURBO);
    }

    [Test]
    public async Task EveryChange_WhenItChangesSomething_ShouldTellTheAdminsOnce()
    {
        OnInstance(TURBO);
        using var scope = Factory.Services.CreateScope();
        var live = new RecordingLiveEvents();
        var admin = ActivatorUtilities.CreateInstance<TranscriptionAdmin>(scope.ServiceProvider, live);

        await admin.SetEnabledAsync(true);
        live.ToAdmins.Count.ShouldBe(1);
        await admin.StartDownloadAsync(PARAKEET);
        live.ToAdmins.Count.ShouldBe(2);
        await admin.OfferAsync("local/" + TURBO, true);
        live.ToAdmins.Count.ShouldBe(3);
        await admin.SetDefaultAsync("local/" + TURBO);
        live.ToAdmins.Count.ShouldBe(4);
        await admin.OfferAsync("local/" + TURBO, false);
        live.ToAdmins.Count.ShouldBe(5);
        await admin.RemoveLocalAsync(TURBO);
        live.ToAdmins.Count.ShouldBe(6);
        // Nothing changes, so nobody is told.
        await admin.SetEnabledAsync(true);
        await admin.OfferAsync("local/" + TURBO, false);

        live.ToAdmins.Count.ShouldBe(6);
        live.ToAdmins.ShouldAllBe(e => e is TranscriptionChanged);
    }

    [Test]
    public async Task Page_WhenTheServerHasJustUnderWhatAModelNeeds_ShouldNotRoundItUp()
    {
        Memory.Set(3_960_000_000);

        var page = await PageAsync();

        page.MemoryLabel.ShouldBe("3.9 GB on this server");
        page.LocalModels.Single(m => m.Id == COHERE).GreyedReason.ShouldBe("Needs 4 GB of memory; this server has 3.9 GB");
    }

    private void OfferTurboElsewhere()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.SpeechModelOffers.Add(new SpeechModelOffer { Ref = "local/" + TURBO, ModelId = TURBO, Label = "Turbo", Offered = true, AddedAt = Clock.GetUtcNow() });
        db.SaveChanges();
    }
}
