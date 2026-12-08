using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.CleanupSettings.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.CleanupSettings;

// Settings › Clean-up: the person's three columns on User, and a read-only look at the Clean-up task's model from Settings › AI. The
// model block is "working" when the task has a model; the address is the provider's name.
[RegisterPerRequest(For = typeof(ICleanupSettingsService))]
public sealed class CleanupSettingsService(AppDbContext db, ICurrentUser currentUser, ILlmRouter router) : ICleanupSettingsService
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
        var route = await router.RouteAsync(LlmTask.Cleanup, null, CancellationToken.None);
        var model = route == null
            ? new CleanupModelView("notSetUp", "No AI model yet", null, user.IsAdmin)
            : new CleanupModelView("working", route.Primary.ModelLabel, route.Primary.ProviderName, user.IsAdmin);
        return new CleanupSettingsView(
            user.CleanupAuto,
            user.CleanupOpenIn.ToString().ToLowerInvariant(),
            user.CleanupDefaultMode.ToString().ToLowerInvariant(),
            CleanupModeExamples.Modes,
            CleanupModeExamples.RAW,
            model,
            PRIVACY_NOTE);
    }
}
