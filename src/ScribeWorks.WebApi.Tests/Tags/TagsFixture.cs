using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Tags;
using ScribeWorks.WebApi.Features.Tags.Data;
using ScribeWorks.WebApi.Tests.Recordings;
using ScribeWorks.WebApi.Tests.Speakers;

namespace ScribeWorks.WebApi.Tests.Tags;

// Shared plumbing for the tag tests: a new person for each test (a tag list belongs to one person, and the limit is 50), and the
// server's own reader, asked with a scope like any other service.
public abstract class TagsFixture : RecordingsFixture
{
    protected RecordingLiveEvents Live { get; } = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices?.Invoke(services);
        services.AddSingleton<ILiveEvents>(Live);
    };

    private readonly System.Runtime.CompilerServices.ConditionalWeakTable<HttpClient, string> _emails = [];

    protected async Task<HttpClient> NewPersonAsync()
    {
        var email = await TestUsers.ApprovedAsync($"tags-{Guid.NewGuid():N}@example.test");
        var client = ClientFor(email);
        _emails.Add(client, email);
        return client;
    }

    protected Task<Guid> IdOfAsync(HttpClient person) => UserIdOfAsync(Client, _emails.TryGetValue(person, out var email) ? email : throw new InvalidOperationException("Not made by NewPersonAsync."));


    protected static Task<Guid> UploadAsync(HttpClient person) => CreateAsync(person, NewRequest($"tags-{Guid.NewGuid():N}"));

    protected async Task<IReadOnlyList<TagView>> TagsOnAsync(Guid recordingId)
    {
        using var scope = Factory.Services.CreateScope();
        var result = await scope.ServiceProvider.GetRequiredService<IRecordingTags>().ForAsync([recordingId]);
        return result[recordingId];
    }

    protected async Task<List<RecordingTag>> RowsAsync(Guid recordingId)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.ToListAsync(db.RecordingTags.Where(r => r.RecordingId == recordingId));
    }
}
