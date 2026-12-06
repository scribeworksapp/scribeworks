using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.CleanupSettings.Contracts;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.CleanupSettings;

// Settings › Clean-up: the person's three columns on User, and a read-only look at the AI model SCR-3's settings resolve. The
// model block is "working" when an endpoint is set, since SCR-3 stores no test result that could show "failing".
[RegisterPerRequest(For = typeof(ICleanupSettingsService))]
public sealed class CleanupSettingsService(AppDbContext db, ICurrentUser currentUser, ILlmSettings llmSettings) : ICleanupSettingsService
{
    private const string PRIVACY_NOTE = "Clean-up sends the transcript's text and your vocabulary to this address. Audio is never sent.";

    public async Task<CleanupSettingsView> GetAsync() => await ViewAsync(await UserAsync());

    public async Task<CleanupSettingsView> UpdateAsync(UpdateCleanupSettingsRequest request)
    {
        var user = await UserAsync();
        user.CleanupAuto = request.AutoCleanUp ?? user.CleanupAuto;
        user.CleanupOpenIn = request.OpenIn == null ? user.CleanupOpenIn : Enum.Parse<CleanupOpenIn>(request.OpenIn, ignoreCase: true);
        user.CleanupDefaultMode = request.DefaultMode == null ? user.CleanupDefaultMode : Enum.Parse<CleanupMode>(request.DefaultMode, ignoreCase: true);
        await db.SaveChangesAsync();
        return await ViewAsync(user);
    }

    private async Task<User> UserAsync()
    {
        var id = currentUser.Id;
        return await db.Users.SingleOrDefaultAsync(u => u.Id == id) ?? throw new NotFoundException("Sign in again.");
    }

    private async Task<CleanupSettingsView> ViewAsync(User user)
    {
        var endpoint = (await llmSettings.GetAsync(CancellationToken.None)).Endpoint;
        var model = endpoint == null
            ? new CleanupModelView("notSetUp", "No AI model yet", null, user.IsAdmin)
            : new CleanupModelView("working", endpoint.Model, AddressOf(endpoint), user.IsAdmin);
        return new CleanupSettingsView(
            user.CleanupAuto,
            user.CleanupOpenIn.ToString().ToLowerInvariant(),
            user.CleanupDefaultMode.ToString().ToLowerInvariant(),
            CleanupModeExamples.Modes,
            CleanupModeExamples.RAW,
            model,
            PRIVACY_NOTE);
    }

    private static string AddressOf(LlmEndpoint endpoint)
    {
        var uri = new Uri(endpoint.BaseUrl);
        return uri.IsDefaultPort ? uri.Host : $"{uri.Host}:{uri.Port}";
    }
}
