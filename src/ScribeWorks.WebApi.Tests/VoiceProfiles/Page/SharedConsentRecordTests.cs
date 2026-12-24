using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.VoiceProfiles;
using ScribeWorks.WebApi.Features.VoiceProfiles.Shared;
using ScribeWorks.WebApi.Tests.VoiceProfiles.Shared;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Page;

// consent-record.txt for each way of signing: its own line, both at once (two lines), and shared later (a third line).
[TestFixture]
public class SharedConsentRecordTests : SharedVoiceFixture
{
    private const string RECORD = "/api/voice-profile/consent-record";
    private const string DEFAULT_PLACES = "EU and EEA; United Kingdom; Switzerland; Illinois; Texas; Washington; Colorado";

    private static async Task<IReadOnlyList<ConsentRecordRow>> RowsAsync(HttpClient client)
    {
        var body = await client.GetStringAsync(RECORD);
        var lines = body.TrimEnd('\n').Split('\n');
        lines[0].ShouldBe(ConsentRecordLine.Header);
        return lines.Skip(1).Select(ConsentRecordLine.Parse).ToList();
    }

    [Test]
    public async Task Record_ForAnOwnConsent_ShouldHaveOneLineWithNoPlaces()
    {
        using var person = await ReadyOnAsync("record-own@example.test");

        var rows = await RowsAsync(person);

        rows.Count.ShouldBe(1);
        (rows[0].ConsentVersion, rows[0].LivesOutside).ShouldBe(("1", null));
    }

    [Test]
    public async Task Record_ForSharedSignedLater_ShouldAddALineWithTheSharedVersionHashAndPlaces()
    {
        const string EMAIL = "record-later@example.test";
        using var person = await ReadyOnAsync(EMAIL);
        Clock.Advance(TimeSpan.FromDays(19));
        (await SignAsync(person, SignBody("Lena Fischer", client: "Pixel 9", locale: null))).EnsureSuccessStatusCode();

        var rows = await RowsAsync(person);

        rows.Count.ShouldBe(2);
        rows[0].ConsentVersion.ShouldBe("1");
        var line = rows[1];
        line.At.ShouldBe(Clock.GetUtcNow());
        (line.ConsentVersion, line.SignedName, line.Locale, line.Client, line.PolicyUrl, line.LivesOutside)
            .ShouldBe(("shared-1", "Lena Fischer", null, "Pixel 9", Kit.VoiceKit.DEFAULT_POLICY_URL, DEFAULT_PLACES));
        line.ConsentHash.ShouldBe(SharedConsentText.Hash(new Uri(Factory.Server.BaseAddress.ToString()).Host, 12, SharedPlaces.Phrase(SharedPlaces.Defaults)));
    }

    [Test]
    public async Task Record_ForBothAtOnce_ShouldHaveTheOwnLineThenTheSharedLineWithTheSameTimeAndName()
    {
        await Voice.SetSwitchAsync(on: true);
        await Voice.SetSharedAsync(on: true);
        const string EMAIL = "record-both@example.test";
        using var person = ClientFor(await TestUsers.ApprovedAsync(EMAIL));
        var body = new { version = "1", agreed = true, signedName = "Lena Fischer", locale = "en-GB", client = "web", shared = new { version = "shared-1", agreed = true, livesOutside = true } };
        (await person.PostAsJsonAsync("/api/voice-profile/consent", body)).EnsureSuccessStatusCode();

        var rows = await RowsAsync(person);

        rows.Count.ShouldBe(2);
        rows.Select(r => r.ConsentVersion).ShouldBe(["1", "shared-1"]);
        rows.Select(r => r.LivesOutside).ShouldBe([null, DEFAULT_PLACES]);
        rows[0].At.ShouldBe(rows[1].At);
        rows[0].SignedName.ShouldBe(rows[1].SignedName);
        rows[0].ConsentHash.ShouldNotBe(rows[1].ConsentHash);
    }

    [Test]
    public async Task Record_ShouldListSignaturesOldestFirstAndStayAfterAStop()
    {
        const string EMAIL = "record-order@example.test";
        using var person = await ReadyOnAsync(EMAIL);
        Clock.Advance(TimeSpan.FromDays(1));
        (await SignAsync(person)).EnsureSuccessStatusCode();
        Clock.Advance(TimeSpan.FromDays(1));
        (await person.PostAsJsonAsync(OWN_ONLY, new { removeNames = false })).EnsureSuccessStatusCode();
        Clock.Advance(TimeSpan.FromDays(1));
        (await SignAsync(person)).EnsureSuccessStatusCode();

        var rows = await RowsAsync(person);

        rows.Select(r => r.ConsentVersion).ShouldBe(["1", "shared-1", "shared-1"]);
        rows.Select(r => r.At).ShouldBe(rows.Select(r => r.At).Order());
    }
}
