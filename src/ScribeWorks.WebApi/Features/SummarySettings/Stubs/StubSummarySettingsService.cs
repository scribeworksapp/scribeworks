// A stub carries a plain note saying what replaces it, and an example endpoint URL.
#pragma warning disable S1135, S1075
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.SummarySettings.Contracts;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.SummarySettings.Stubs;

// TODO: replace with the real service, which reads and saves the endpoint settings (environment first), the server default for
// new people and each person's own default, and tests the endpoint through the named "llm" client.
[RegisterPerRequest(For = typeof(ISummarySettingsService))]
public sealed class StubSummarySettingsService(AppDbContext db, ICurrentUser currentUser) : ISummarySettingsService
{
    private const string BASE_URL = "https://openrouter.ai/api/v1";

    private static readonly IReadOnlyList<DefaultChoiceView> Templates =
    [
        new(Guid.Parse("5b1e0c3a-0000-4a6e-9d10-000000000001"), "Meeting", "builtIn", true),
        new(Guid.Parse("5b1e0c3a-0000-4a6e-9d10-000000000002"), "Interview", "builtIn", true),
        new(Guid.Parse("5b1e0c3a-0000-4a6e-9d10-000000000006"), "General", "builtIn", false),
    ];

    public async Task<SummarySettingsView> GetAsync()
    {
        var isAdmin = await db.Users.AnyAsync(u => u.Id == currentUser.Id && u.IsAdmin);
        var admin = isAdmin
            ? new AdminSettingsView(
                new EndpointView(BASE_URL, "meta-llama/llama-3.1-8b-instruct", 8192, true, "3f9a", new LockedByView(null, null, null, null)),
                new AdminDefaultsView(true, SummaryModes.DETECT, null, null, new BackfillStatusView(false, 38, 0, "38 recordings have no summary.")))
            : null;
        return new SummarySettingsView(
            isAdmin,
            new YourDefaultView(SummaryModes.DETECT, null, null, Templates),
            new PrivacyView(true, "openrouter.ai", BASE_URL, "meta-llama/llama-3.1-8b-instruct", "Joel"),
            admin);
    }

    public Task<SummarySettingsView> UpdateAsync(UpdateSummarySettingsRequest request) => GetAsync();

    public Task<SummarySettingsView> UpdateMineAsync(MySummaryDefaultRequest request) => GetAsync();

    public Task<TestConnectionResult> TestAsync(TestConnectionRequest request) => Task.FromResult(new TestConnectionResult(
        true,
        "The model answered in 1.4 s",
        "With 8,192 tokens, a 1-hour transcript (about 9,000 words) is summarised in about 4 parts.",
        ["meta-llama/llama-3.1-8b-instruct"],
        1.4,
        "about 4 parts"));
}
