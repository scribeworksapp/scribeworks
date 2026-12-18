using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Features.Summaries.Templates;
using ScribeWorks.WebApi.Features.Tags.Data;
using ScribeWorks.WebApi.Tests.Tags;

namespace ScribeWorks.WebApi.Tests.Summaries.Pipeline;

// C6: the job offers the owner's tags and saves the model's choice with the new version.
[TestFixture]
public class RunnerTagsTests : RunnerFixture
{
    private readonly CompetingTagPut _competing = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices?.Invoke(services);
        services.AddSingleton(_competing);
        services.AddSingleton<CompetingTagInterceptor>();
        services.ConfigureDbContext<AppDbContext>((provider, options) => options.AddInterceptors(provider.GetRequiredService<CompetingTagInterceptor>()));
    };

    [SetUp]
    public void ResetCompeting() => _competing.Reset();

    [Test]
    public async Task Run_ShouldOfferOnlyTheOwnersTagsWithADescription()
    {
        var (id, person) = await FixedAsync();
        var other = ClientFor(await TestUsers.ApprovedAsync($"runner-{Guid.NewGuid():N}@example.test"));
        var offered = await TagKit.AddAsync(person, "Hiring", "Interviews and offers");
        await TagKit.AddAsync(person, "Handmade");
        await TagKit.AddAsync(other, "Theirs", "Somebody else's tag");
        var deleted = await TagKit.AddAsync(person, "Gone", "Deleted before the run");
        (await person.DeleteAsync($"/api/tags/{deleted}")).EnsureSuccessStatusCode();

        await RunAsync(id);

        Engine.LastTranscript!.Tags!.Select(t => (t.Id, t.Name, t.Description)).ShouldBe([(offered, "Hiring", "Interviews and offers")]);
    }

    [Test]
    public async Task WhenThereAreNoTagsToOffer_ShouldSendNone()
    {
        var (id, person) = await FixedAsync();
        await TagKit.AddAsync(person, "Handmade");

        await RunAsync(id);

        Engine.LastTranscript!.Tags!.ShouldBeEmpty();
    }

    [Test]
    public async Task FirstSummary_ShouldPutTheModelsTagsOn()
    {
        var (id, person) = await FixedAsync();
        var hiring = await TagKit.AddAsync(person, "Hiring", "Interviews");
        await TagKit.AddAsync(person, "Roadmap", "Plans");
        Engine.TagIds = [hiring];

        await RunAsync(id);

        var rows = await RowsAsync(id);
        var row = rows.ShouldHaveSingleItem();
        row.TagId.ShouldBe(hiring);
        row.AddedBy.ShouldBe(TagActor.Model);
        row.RemovedAt.ShouldBeNull();
        (await Probe.ReadAsync(id))!.Summary.State.ShouldBe(SummaryState.Ready);
    }

    [Test]
    public async Task FirstSummary_ShouldReplaceATagAddedWhileItRan()
    {
        var (id, person) = await FixedAsync();
        var hiring = await TagKit.AddAsync(person, "Hiring", "Interviews");
        var byHand = await TagKit.AddAsync(person, "Roadmap", "Plans");
        await TagKit.PutOnAsync(person, id, byHand);
        Engine.TagIds = [hiring];

        await RunAsync(id);

        var rows = await RowsAsync(id);
        Live(rows).ShouldBe([hiring]);
        var removed = rows.Single(r => r.TagId == byHand);
        removed.RemovedBy.ShouldBe(TagActor.Model);
        removed.AddedBy.ShouldBe(TagActor.Person);
        removed.RemovedAt.ShouldNotBeNull();
    }

    [Test]
    public async Task Regenerate_ShouldReplaceEveryTag()
    {
        var (id, person) = await FixedAsync();
        var chosen = await TagKit.AddAsync(person, "Hiring", "Interviews");
        var withDescription = await TagKit.AddAsync(person, "Roadmap", "Plans");
        var noDescription = await TagKit.AddAsync(person, "Handmade");
        Engine.TagIds = [chosen];
        await RunAsync(id);
        await TagKit.PutOnAsync(person, id, withDescription);
        await TagKit.PutOnAsync(person, id, noDescription);

        await RunAsync(id);

        var rows = await RowsAsync(id);
        Live(rows).ShouldBe([chosen]);
        rows.Where(r => r.RemovedAt != null).Select(r => r.TagId).ShouldBe([withDescription, noDescription], ignoreOrder: true);
        rows.Where(r => r.RemovedAt != null).ShouldAllBe(r => r.RemovedBy == TagActor.Model);
    }

    [Test]
    public async Task WhenTheModelChoseNone_ShouldTakeAllOff()
    {
        var (id, person) = await FixedAsync();
        var tag = await TagKit.AddAsync(person, "Hiring", "Interviews");
        await TagKit.PutOnAsync(person, id, tag);
        Engine.TagIds = [];

        await RunAsync(id);

        Live(await RowsAsync(id)).ShouldBeEmpty();
    }

    [Test]
    public async Task WhenTheReplyHadNoTagsLine_ShouldKeepThem()
    {
        var (id, person) = await FixedAsync();
        var tag = await TagKit.AddAsync(person, "Hiring", "Interviews");
        await TagKit.PutOnAsync(person, id, tag);
        Engine.TagIds = null;

        await RunAsync(id);

        Live(await RowsAsync(id)).ShouldBe([tag]);
    }

    [Test]
    public async Task WhenTheRunFails_ShouldKeepThem()
    {
        var (id, person) = await FixedAsync();
        var tag = await TagKit.AddAsync(person, "Hiring", "Interviews");
        await TagKit.PutOnAsync(person, id, tag);
        Engine.TagIds = [];
        Engine.FailWith = new LlmFailure(LlmFailureKind.TimedOut, "example.com did not answer.");

        await RunAsync(id);

        (await Probe.ReadAsync(id))!.Summary.State.ShouldBe(SummaryState.Failed);
        Live(await RowsAsync(id)).ShouldBe([tag]);
    }

    [Test]
    public async Task ATagDeletedWhileRunning_ShouldBeSkipped()
    {
        var (id, person) = await FixedAsync();
        var kept = await TagKit.AddAsync(person, "Hiring", "Interviews");
        var deleted = await TagKit.AddAsync(person, "Roadmap", "Plans");
        Engine.TagIds = [kept, deleted];
        (await person.DeleteAsync($"/api/tags/{deleted}")).EnsureSuccessStatusCode();

        await RunAsync(id);

        var rows = await RowsAsync(id);
        rows.Select(r => r.TagId).ShouldBe([kept]);
        (await Probe.ReadAsync(id))!.Summary.State.ShouldBe(SummaryState.Ready);
    }

    [Test]
    public async Task ATagThatStays_ShouldKeepItsRow()
    {
        var (id, person) = await FixedAsync();
        var tag = await TagKit.AddAsync(person, "Hiring", "Interviews");
        await TagKit.PutOnAsync(person, id, tag);
        var before = (await RowsAsync(id)).Single();
        Engine.TagIds = [tag];

        await RunAsync(id);

        var after = (await RowsAsync(id)).ShouldHaveSingleItem();
        after.Id.ShouldBe(before.Id);
        after.AddedBy.ShouldBe(TagActor.Person);
        after.RemovedAt.ShouldBeNull();
    }

    [Test]
    public async Task WhenTheOwnerAddsTheSameTagAtTheSameMoment_ShouldStillSaveTheSummary()
    {
        var (id, person) = await FixedAsync();
        var tag = await TagKit.AddAsync(person, "Hiring", "Interviews");
        var other = await TagKit.AddAsync(person, "Roadmap", "Plans");
        await TagKit.PutOnAsync(person, id, other);
        Engine.TagIds = [tag];
        _competing.Arm(id, tag);

        await RunAsync(id);

        _competing.Fired.ShouldBeTrue();
        var snapshot = (await Probe.ReadAsync(id))!;
        snapshot.Summary.State.ShouldBe(SummaryState.Ready);
        snapshot.Versions.Count.ShouldBe(1);
        var rows = await RowsAsync(id);
        Live(rows).ShouldBe([tag]);
        rows.Count(r => r.TagId == tag).ShouldBe(1);
        rows.Single(r => r.TagId == other).RemovedBy.ShouldBe(TagActor.Model);
    }

    private Task<(Guid RecordingId, HttpClient Person)> FixedAsync() => QueuedAsync(mode: "fixed", fixedKey: BuiltInTemplates.MEETING);

    private static List<Guid> Live(List<RecordingTag> rows) => [.. rows.Where(r => r.RemovedAt == null).Select(r => r.TagId)];

    private async Task<List<RecordingTag>> RowsAsync(Guid recordingId)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.RecordingTags.AsNoTracking().Where(r => r.RecordingId == recordingId).ToListAsync();
    }

    private sealed class CompetingTagPut
    {
        public Guid? RecordingId { get; private set; }

        public Guid? TagId { get; private set; }

        public bool Fired { get; set; }

        public void Arm(Guid recordingId, Guid tagId)
        {
            RecordingId = recordingId;
            TagId = tagId;
        }

        public void Reset()
        {
            RecordingId = null;
            TagId = null;
            Fired = false;
        }
    }

    // When armed, the owner puts the tag on by hand just before the job's save, so the unique index refuses the model's row.
    private sealed class CompetingTagInterceptor(IServiceScopeFactory scopes, CompetingTagPut armed, TimeProvider clock) : SaveChangesInterceptor
    {
        private static readonly AsyncLocal<bool> Inside = new();

        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (armed.RecordingId is { } recordingId && armed.TagId is { } tagId && !armed.Fired && !Inside.Value && eventData.Context is AppDbContext db
                && db.ChangeTracker.Entries<RecordingTag>().Any(e => e.State == EntityState.Added && e.Entity.RecordingId == recordingId && e.Entity.TagId == tagId))
            {
                Inside.Value = true;
                try
                {
                    await using var scope = scopes.CreateAsyncScope();
                    var other = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                    other.RecordingTags.Add(new RecordingTag { Id = Guid.NewGuid(), RecordingId = recordingId, TagId = tagId, AddedAt = clock.GetUtcNow(), AddedBy = TagActor.Person });
                    await other.SaveChangesAsync(cancellationToken);
                    armed.Fired = true;
                }
                finally
                {
                    Inside.Value = false;
                }
            }

            return await base.SavingChangesAsync(eventData, result, cancellationToken);
        }
    }
}
