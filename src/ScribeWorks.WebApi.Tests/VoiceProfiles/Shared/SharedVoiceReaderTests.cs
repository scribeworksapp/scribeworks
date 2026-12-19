using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Shared;

// The reader has no route of its own yet, so these tests resolve it from the app's services. Each test uses people of its own.
[TestFixture]
public class SharedVoiceReaderTests : VoiceFixture
{
    private static readonly string Sha = SpeakerModels.EMBEDDING_SHA;

    private static readonly float[] Print = [0.6f, 0.8f, 0f];

    private async Task<(Guid Recording, Guid Owner, string Good)> SetUpAsync(string tag)
    {
        await Voice.SetSwitchAsync(on: true);
        await Voice.SetSharedAsync(on: true);
        var recording = await CreateAsync(Client, NewRequest($"shared-reader-{tag}"));
        var ownerEmail = await TestUsers.ApprovedAsync($"owner-{tag}@example.test");
        await Voice.SeedSharedProfileAsync(ownerEmail, Print, Sha);
        var good = await TestUsers.ApprovedAsync($"good-{tag}@example.test");
        await Voice.SeedSharedProfileAsync(good, Print, Sha);
        return (recording, await Voice.ReadUserIdAsync(ownerEmail), good);
    }

    private async Task<T> ReadAsync<T>(Func<ISharedVoiceReader, Task<T>> read)
    {
        using var scope = Factory.Services.CreateScope();
        return await read(scope.ServiceProvider.GetRequiredService<ISharedVoiceReader>());
    }

    private async Task<IReadOnlyList<SharedPrint>> PrintsAsync(Guid recording, Guid owner)
        => await ReadAsync(r => r.PrintsForAsync(recording, owner));

    private static IEnumerable<TestCaseData> Excluded()
    {
        yield return Case("own-only", async (v, _, email) => await v.SeedProfileAsync(email, Print, Sha), approved: true);
        yield return Case("declined", async (v, recording, email) =>
        {
            await v.SeedSharedProfileAsync(email, Print, Sha);
            await v.SeedDeclineAsync(recording, email);
        }, approved: true);
        yield return Case("rejected", async (v, _, email) => await v.SeedSharedProfileAsync(email, Print, Sha), approved: false);
        yield return Case("unreadable print", async (v, _, email) =>
        {
            await v.SeedSharedProfileAsync(email, Print, Sha);
            await v.MakePrintUnreadableAsync(email);
        }, approved: true);
        yield return Case("old shared consent", async (v, _, email) => await v.SeedSharedProfileAsync(email, Print, Sha, sharedVersion: "shared-0"), approved: true);
        yield return Case("another policy address", async (v, _, email) => await v.SeedSharedProfileAsync(email, Print, Sha, policyUrl: "https://example.com/older"), approved: true);
        yield return Case("another model", async (v, _, email) => await v.SeedSharedProfileAsync(email, Print, new string('a', 64)), approved: true);
    }

    private static TestCaseData Case(string name, Func<Kit.VoiceKit, Guid, string, Task> arrange, bool approved)
        => new TestCaseData(arrange, approved).SetName($"PrintsForAsync_Without_{name.Replace(' ', '_')}_ShouldLeaveThemOut");

    [TestCaseSource(nameof(Excluded))]
    public async Task PrintsForAsync_WhenSomeoneIsNotEligible_ShouldLeaveThemOut(Func<Kit.VoiceKit, Guid, string, Task> arrange, bool approved)
    {
        var tag = Guid.NewGuid().ToString("N")[..8];
        var (recording, owner, good) = await SetUpAsync(tag);
        var other = approved ? await TestUsers.ApprovedAsync($"other-{tag}@example.test") : await TestUsers.RejectedAsync($"other-{tag}@example.test");
        await arrange(Voice, recording, other);

        var prints = await PrintsAsync(recording, owner);

        var mine = new[] { await Voice.ReadUserIdAsync(good), await Voice.ReadUserIdAsync(other) };
        prints.Where(p => mine.Contains(p.UserId)).Select(p => p.UserId).ShouldBe([mine[0]]);
    }

    [Test]
    public async Task PrintsForAsync_WhenEveryoneIsEligible_ShouldLeaveOutTheOwnerAndOrderByUserId()
    {
        var tag = Guid.NewGuid().ToString("N")[..8];
        var (recording, owner, good) = await SetUpAsync(tag);
        var second = await TestUsers.ApprovedAsync($"second-{tag}@example.test");
        await Voice.SeedSharedProfileAsync(second, Print, Sha);

        var prints = await PrintsAsync(recording, owner);

        var mine = new[] { await Voice.ReadUserIdAsync(good), await Voice.ReadUserIdAsync(second) };
        prints.Where(p => mine.Contains(p.UserId)).Select(p => p.UserId).ShouldBe(mine, ignoreOrder: true);
        prints.Select(p => p.UserId).ShouldBe(prints.Select(p => p.UserId).Order());
        prints.ShouldNotContain(p => p.UserId == owner);
        prints.ShouldAllBe(p => p.ModelSha == Sha && p.Print.SequenceEqual(Print));
    }

    [TestCase(false, true)]
    [TestCase(true, false)]
    public async Task PrintsForAsync_WhenEitherSwitchIsOff_ShouldBeEmpty(bool voiceOn, bool sharedOn)
    {
        var (recording, owner, _) = await SetUpAsync(Guid.NewGuid().ToString("N")[..8]);
        await Voice.SetSwitchAsync(voiceOn);
        await Voice.SetSharedAsync(sharedOn);

        (await PrintsAsync(recording, owner)).ShouldBeEmpty();
        (await ReadAsync(r => r.IsOnAsync())).ShouldBeFalse();
    }

    [Test]
    public async Task IsOnAsync_WhenBothSwitchesAreOn_ShouldBeTrue()
    {
        await SetUpAsync(Guid.NewGuid().ToString("N")[..8]);

        (await ReadAsync(r => r.IsOnAsync())).ShouldBeTrue();
    }

    [Test]
    public async Task SignedAsync_WhileTheSharedSwitchIsOff_ShouldStillCountThePerson()
    {
        var tag = Guid.NewGuid().ToString("N")[..8];
        var (_, _, good) = await SetUpAsync(tag);
        var own = await TestUsers.ApprovedAsync($"own-{tag}@example.test");
        await Voice.SeedProfileAsync(own, Print, Sha);
        var outdated = await TestUsers.ApprovedAsync($"outdated-{tag}@example.test");
        await Voice.SeedSharedProfileAsync(outdated, Print, Sha, sharedVersion: "shared-0");
        await Voice.SetSharedAsync(on: false);
        var ids = new[] { await Voice.ReadUserIdAsync(good), await Voice.ReadUserIdAsync(own), await Voice.ReadUserIdAsync(outdated) };

        var signed = await ReadAsync(r => r.SignedAsync(ids));

        signed.ShouldBe([ids[0]]);
    }
}
