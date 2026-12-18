using System.Net;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Features.Transcription.Requests;

namespace ScribeWorks.WebApi.Tests.Transcription.Requests;

// A local model that can't be used is never replaced by a cloud one, even when the person agreed to that provider and the admin made
// it the default: the audio would leave the server.
[TestFixture]
public class LocalNeverFallsBackTests : ServerRequestsFixture
{
    [Test]
    public async Task Create_ForALocalModelThatIsNotOffered_ShouldUseTheFirstLocalModelNotTheCloudDefault()
    {
        await OfferAsync(true, true, CloudRef, TURBO, CloudRef);
        await ConsentAsync();

        var id = await CreatedForServerAsync("never-cloud-create", COHERE);

        var row = await RowAsync(id);
        (row.TranscribeModel, row.TranscribeModelNote).ShouldBe((TURBO, SpeechModelChoice.NOT_OFFERED_NOTE));
    }

    [TestCase(COHERE)]
    [TestCase("local/no-such-model")]
    public async Task Create_ForALocalModelWhenOnlyACloudModelIsUsable_ShouldAnswer409Off(string requested)
    {
        await OfferAsync(true, true, CloudRef, CloudRef);
        await ConsentAsync();

        var response = await CreateForServerAsync(Client, "never-cloud-only", requested);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await response.Content.ReadAsStringAsync()).ShouldContain(SpeechModelChoice.OFF);
    }

    [Test]
    public async Task Create_ForACloudModelThatCantBeUsed_ShouldStillFallBackToTheDefault()
    {
        await OfferAsync(true, false, TURBO, TURBO, CloudRef);

        var id = await CreatedForServerAsync("cloud-asked-off", CloudRef);

        (await RowAsync(id)).TranscribeModel.ShouldBe(TURBO);
    }

    [Test]
    public async Task AskAgain_ForARecordingMadeForALocalModelThatIsGone_ShouldUseALocalModelNotTheCloudDefault()
    {
        await OfferAsync(true, true, CloudRef, COHERE, TURBO, CloudRef);
        await ConsentAsync();
        var id = await QueuedForServerAsync("never-cloud-ask");
        await ChangeDbAsync(async db =>
        {
            var row = await db.Recordings.SingleAsync(r => r.Id == id);
            row.TranscribeState = TranscribeState.Failed;
            row.TranscribeModel = COHERE;
            await db.SpeechModelOffers.Where(o => o.Ref == COHERE).ExecuteDeleteAsync();
        });

        (await AskAsync(Client, id)).StatusCode.ShouldBe(HttpStatusCode.Accepted);

        var row = await RowAsync(id);
        (row.TranscribeModel, row.TranscribeModelNote).ShouldBe((TURBO, SpeechModelChoice.NOT_OFFERED_NOTE));
    }

    [Test]
    public async Task AskAgain_ForALocalRecordingWhenOnlyACloudModelIsUsable_ShouldAnswer409OffAndChangeNothing()
    {
        await OfferAsync(true, true, CloudRef, COHERE, CloudRef);
        await ConsentAsync();
        var id = await QueuedForServerAsync("never-cloud-ask-only");
        await ChangeDbAsync(async db =>
        {
            var row = await db.Recordings.SingleAsync(r => r.Id == id);
            row.TranscribeState = TranscribeState.Failed;
            row.TranscribeModel = COHERE;
            await db.SpeechModelOffers.Where(o => o.Ref == COHERE).ExecuteDeleteAsync();
        });

        var response = await AskAsync(Client, id);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await response.Content.ReadAsStringAsync()).ShouldContain(SpeechModelChoice.OFF);
        var row = await RowAsync(id);
        (row.TranscribeState, row.TranscribeModel).ShouldBe((TranscribeState.Failed, COHERE));
    }
}
