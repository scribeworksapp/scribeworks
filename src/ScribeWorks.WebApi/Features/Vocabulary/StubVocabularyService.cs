using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Vocabulary.Contracts;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Vocabulary;

// Picks a golden (src/contracts/vocabulary) and writes nothing. Mine gets page-mine, the server list gets the admin or member page.
#pragma warning disable S1135
// TODO: replace with the real service that reads terms, applications and clean-up rows and writes through VocabularyWriter.
#pragma warning restore S1135
[RegisterPerRequest(For = typeof(IVocabularyService))]
public sealed class StubVocabularyService(AppDbContext db, ICurrentUser currentUser) : IVocabularyService
{
    private static readonly Guid RecordingId = Guid.Parse("2f1c0c7e-5a3b-4a39-8c8e-0d7f4a9b1c01");

    private static readonly TermRowView Kubectl = new(
        Guid.Parse("0b6f2f0e-6f51-4c1b-9d57-5d0c1f6a1a01"), "kubectl", ["cube control"], null, "0", "—", "Just now · from a transcript", "You", ["commonWord"], 5);

    private static readonly VocabularyCountsView Counts = new(23, 41);

    public async Task<VocabularyPageView> GetPageAsync(string list, string? query, int skip)
    {
        if (list == "mine")
        {
            TermRowView[] rows =
            [
                Kubectl,
                new(Guid.Parse("0b6f2f0e-6f51-4c1b-9d57-5d0c1f6a1a02"), "MinIO", ["min io", "mini o"], "Our object store", "17 in 4 recordings", "Tue 25 Nov", "20 Nov · typed", "You", [], 0),
                new(Guid.Parse("0b6f2f0e-6f51-4c1b-9d57-5d0c1f6a1a03"), "Grafana Loki", [], null, "3 in 2 recordings", "Thu 20 Nov", "3 Nov · CSV", "You", ["spellingOnly"], 0),
                new(Guid.Parse("0b6f2f0e-6f51-4c1b-9d57-5d0c1f6a1a04"), "Postgres", ["postcards"], null, "2 in 2 recordings", "Wed 19 Nov", "1 Nov · typed", "You", ["overridesServer"], 0),
            ];
            return new VocabularyPageView("mine", false, Counts, rows, 23, "Showing 4 of 23");
        }

        var isAdmin = await db.Users.AsNoTracking().AnyAsync(u => u.Id == currentUser.Id && u.IsAdmin);
        var by = isAdmin ? "You" : "Sam";
        TermRowView[] server =
        [
            new(Guid.Parse("0b6f2f0e-6f51-4c1b-9d57-5d0c1f6a1b01"), "Halyard", ["hal yard", "howl yard"], null, "38 in 7 recordings", "Mon 24 Nov", "3 Nov · typed", by, ["commonWord"], 0),
            new(Guid.Parse("0b6f2f0e-6f51-4c1b-9d57-5d0c1f6a1b02"), "Northwind", ["north wind"], "Customer name", "9 in 3 recordings", "Fri 21 Nov", "3 Nov · CSV", by, [], 0),
        ];
        return new VocabularyPageView("server", isAdmin, Counts, server, 41, "Showing 2 of 41");
    }

    public Task<AddTermResult> AddAsync(AddTermRequest request) => Task.FromResult(new AddTermResult(
        Kubectl, 5, "kubectl added. 5 recordings are being cleaned up again. Phones get it on their next sync."));

    public Task<TermRowView> UpdateAsync(Guid id, UpdateTermRequest request) => Task.FromResult(Kubectl);

    public Task DeleteAsync(Guid id) => Task.CompletedTask;

    public Task<AffectedView> AffectedAsync(IReadOnlyList<string> heard, Guid? exclude) =>
        Task.FromResult(new AffectedView(4, [RecordingId], "4 other recordings say “cube control”"));

    public Task<RecleanResult> RecleanAsync(IReadOnlyList<Guid> recordingIds) => Task.FromResult(new RecleanResult(1));

    public Task<PhoneVocabularyView> PhoneAsync() => Task.FromResult(new PhoneVocabularyView(
        "2026-12-06T07:15:00Z",
        ["kubectl", "MinIO", "Halyard"],
        new PhoneCountsView(64, 23, 41),
        [
            new(Kubectl.Id, "kubectl", ["cube control"], "mine", false, false, "0", true),
            new(Guid.Parse("0b6f2f0e-6f51-4c1b-9d57-5d0c1f6a1b01"), "Halyard", ["hal yard", "howl yard"], "server", true, false, "38×", false),
        ]));
}
