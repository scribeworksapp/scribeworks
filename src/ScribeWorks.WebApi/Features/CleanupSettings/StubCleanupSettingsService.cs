using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.CleanupSettings.Contracts;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.CleanupSettings;

// Returns the member or admin golden (src/contracts/cleanup-settings) and saves nothing.
#pragma warning disable S1135
// TODO: replace with the real service that reads and writes the person's three clean-up columns and the AI model state.
#pragma warning restore S1135
[RegisterPerRequest(For = typeof(ICleanupSettingsService))]
public sealed class StubCleanupSettingsService(AppDbContext db, ICurrentUser currentUser) : ICleanupSettingsService
{
    private static readonly IReadOnlyList<CleanupModeView> Modes =
    [
        new("verbatim", "Verbatim", "Every word kept. Fixes punctuation, casing and vocabulary words.", "Um, so, so the main thing this week is, uh, the blob store for Halyard."),
        new("light", "Light", "Also removes fillers, repeats and false starts. Adds paragraphs.", "The main thing this week is the blob store for Halyard."),
        new("polished", "Polished", "Also smooths broken sentences and grammar. Never adds facts.", "This week's main topic is the blob store for Halyard."),
    ];

    public async Task<CleanupSettingsView> GetAsync()
    {
        var userId = currentUser.Id;
        var isAdmin = await db.Users.AsNoTracking().AnyAsync(u => u.Id == userId && u.IsAdmin);
        return new CleanupSettingsView(
            true,
            "clean",
            "light",
            Modes,
            "um so so the main thing this week is uh the blob store for hal yard",
            new CleanupModelView("working", "qwen2.5:14b", "ollama.internal:11434", isAdmin),
            "Clean-up sends the transcript's text and your vocabulary to this address. Audio is never sent.");
    }

    public Task<CleanupSettingsView> UpdateAsync(UpdateCleanupSettingsRequest request) => GetAsync();
}
