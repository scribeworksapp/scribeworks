using ScribeWorks.WebApi.Features.VoiceProfiles;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Page;

[TestFixture]
public class ConsentRecordTests : PageFixture
{
    private const string RECORD = "/api/voice-profile/consent-record";

    private static async Task<(string Type, string Body)> RecordOfAsync(HttpClient client)
    {
        using var response = await client.GetAsync(RECORD);
        response.EnsureSuccessStatusCode();
        return (response.Content.Headers.ContentType!.MediaType!, await response.Content.ReadAsStringAsync());
    }

    [Test]
    public async Task Record_ShouldListEveryConsentInTheGoldenFormat()
    {
        const string EMAIL = "record-list@example.test";
        await Voice.SetSwitchAsync(on: true);
        await TestUsers.ApprovedAsync(EMAIL);
        var older = new DateTimeOffset(2026, 1, 1, 8, 0, 0, TimeSpan.Zero);
        await Voice.SeedEventAsync(EMAIL, VoiceEventKind.Consented, older.AddDays(5));
        await Voice.SeedEventAsync(EMAIL, VoiceEventKind.Consented, older);
        await Voice.SeedEventAsync(EMAIL, VoiceEventKind.Deleted, older.AddDays(9));

        var (type, body) = await RecordOfAsync(ClientFor(EMAIL));

        type.ShouldBe("text/plain");
        var lines = body.TrimEnd('\n').Split('\n');
        lines[0].ShouldBe(ConsentRecordLine.Header);
        lines.Length.ShouldBe(3);
        var rows = lines.Skip(1).Select(ConsentRecordLine.Parse).ToList();
        rows[0].At.ShouldBe(older);
        rows[1].At.ShouldBe(older.AddDays(5));
        rows.ShouldAllBe(r => r.ConsentVersion == "1" && r.Client == "web" && r.Locale == "en-GB");
    }

    [Test]
    public async Task Record_ShouldStayAfterDelete()
    {
        const string EMAIL = "record-stays@example.test";
        await ReadyPersonAsync(EMAIL);
        using var person = ClientFor(EMAIL);
        (await person.DeleteAsync(PAGE)).EnsureSuccessStatusCode();

        var (_, body) = await RecordOfAsync(person);

        body.TrimEnd('\n').Split('\n').Length.ShouldBe(2);
    }

    [Test]
    public async Task Record_ShouldNeverShowAnotherPersonsConsent()
    {
        await Voice.SetSwitchAsync(on: true);
        await TestUsers.ApprovedAsync("record-mine@example.test");
        await TestUsers.ApprovedAsync("record-theirs@example.test");
        await Voice.SeedEventAsync("record-theirs@example.test", VoiceEventKind.Consented, Clock.GetUtcNow());

        var (_, body) = await RecordOfAsync(ClientFor("record-mine@example.test"));

        body.ShouldBe(ConsentRecordLine.Header + "\n");
    }
}
