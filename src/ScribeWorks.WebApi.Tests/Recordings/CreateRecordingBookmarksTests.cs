using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings.Contracts;

namespace ScribeWorks.WebApi.Tests.Recordings;

[TestFixture]
public class CreateRecordingBookmarksTests : RecordingsFixture
{
    [Test]
    public async Task Create_WhenBookmarksUnsortedWithDuplicates_ShouldStoreSortedDistinct()
    {
        var id = await CreateAsync(Client, NewRequest("marks-sorted") with { BookmarksMs = [17500, 4200, 4200] });

        (await StoredAsync(id)).ShouldBe([4200L, 17500L]);
    }

    [Test]
    public async Task Create_WhenBookmarksAbsent_ShouldStoreEmpty()
    {
        var id = await CreateAsync(Client, NewRequest("marks-absent"));

        (await StoredAsync(id)).ShouldBeEmpty();
    }

    [Test]
    public async Task Create_WhenMoreThan1000Bookmarks_ShouldReturn400()
    {
        var marks = Enumerable.Range(0, 1001).Select(i => (long)i).ToList();

        var response = await Client.PostAsJsonAsync("/api/recordings", NewRequest("marks-many") with { BookmarksMs = marks });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task Create_When1000Bookmarks_ShouldStoreThem()
    {
        var marks = Enumerable.Range(0, 1000).Select(i => (long)i).ToList();

        var id = await CreateAsync(Client, NewRequest("marks-max") with { BookmarksMs = marks });

        (await StoredAsync(id)).Count.ShouldBe(1000);
    }

    [Test]
    public async Task Create_WhenABookmarkIsNegative_ShouldReturn400()
    {
        var response = await Client.PostAsJsonAsync("/api/recordings", NewRequest("marks-negative") with { BookmarksMs = [-1] });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task Create_WhenABookmarkIsPastDuration_ShouldReturn400()
    {
        var response = await Client.PostAsJsonAsync("/api/recordings", NewRequest("marks-late") with { BookmarksMs = [3_723_001] });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    private async Task<IReadOnlyList<long>> StoredAsync(Guid id)
    {
        using var scope = Factory.Services.CreateScope();
        var row = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Recordings.AsNoTracking().SingleAsync(r => r.Id == id);
        return row.BookmarksMs;
    }
}
