using System.Globalization;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Settings;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;

namespace ScribeWorks.WebApi.Features.Ai.Alerts;

[RegisterPerRequest(For = typeof(IAiAlerts))]
public class AiAlerts(IAiCaller caller, AppDbContext db, TimeProvider clock) : IAiAlerts
{
    public async Task<IReadOnlyList<AiAlertView>> ListAsync()
    {
        if (!caller.IsAdminInBrowser)
        {
            return [];
        }

        var alerts = new List<AiAlertView>();
        alerts.AddRange(await ProviderAlertsAsync());
        alerts.AddRange(await GoneModelAlertsAsync());
        return alerts;
    }

    private async Task<List<AiAlertView>> ProviderAlertsAsync()
    {
        var broken = await db.LlmProviders.AsNoTracking()
            .Where(p => p.DeletedAt == null && (p.Status == ProviderStatus.Unreachable || p.Status == ProviderStatus.KeyRefused || p.Status == ProviderStatus.NoCredit))
            .ToListAsync();
        if (broken.Count == 0)
        {
            return [];
        }

        var summaryWaits = await db.Summaries.AsNoTracking()
            .Where(s => s.State == SummaryState.Waiting && s.WaitingForProviderId != null)
            .Select(s => new Waiter(s.WaitingForProviderId!.Value, s.RecordingId))
            .ToListAsync();
        var cleanWaits = await db.CleanTranscripts.AsNoTracking()
            .Where(c => c.State == CleanTranscriptState.Waiting && c.WaitingForProviderId != null)
            .Select(c => new Waiter(c.WaitingForProviderId!.Value, c.RecordingId))
            .ToListAsync();
        var waits = summaryWaits.Concat(cleanWaits).ToList();

        return broken
            .OrderBy(p => p.StatusSince)
            .ThenBy(p => p.Name)
            .Select(p =>
            {
                var waiting = waits.Where(w => w.ProviderId == p.Id).Select(w => w.RecordingId).Distinct().Count();
                return new AiAlertView(
                    CodeOf(p.Status),
                    p.Id,
                    TitleOf(p),
                    WaitingDetail(waiting),
                    ActionOf(p),
                    Since(p.StatusSince));
            })
            .ToList();
    }

    private async Task<List<AiAlertView>> GoneModelAlertsAsync()
    {
        var rows = await db.LlmTaskSettings.AsNoTracking().Where(s => s.ProviderId != null && s.ModelId != null).OrderBy(s => s.Task).ToListAsync();
        if (rows.Count == 0)
        {
            return [];
        }

        var models = await db.LlmModels.AsNoTracking().ToListAsync();
        var providers = await db.LlmProviders.AsNoTracking().Where(p => p.DeletedAt == null).ToListAsync();
        var alerts = new List<AiAlertView>();
        foreach (var row in rows)
        {
            var gone = models.SingleOrDefault(m => m.ProviderId == row.ProviderId && m.ModelId == row.ModelId);
            var provider = providers.SingleOrDefault(p => p.Id == row.ProviderId);
            if (gone?.GoneAt == null || provider == null)
            {
                continue;
            }

            var fallback = models.SingleOrDefault(m => m.ProviderId == row.FallbackProviderId && m.ModelId == row.FallbackModelId);
            var task = AiSettingsText.TaskLabel(row.Task);
            // The router uses a fallback only while it is enabled, not gone, and its provider is not deleted.
            var detail = fallback is { GoneAt: null, Enabled: true } && providers.Any(p => p.Id == fallback.ProviderId)
                ? $"{task} now runs on its fallback, {fallback.Label}."
                : $"{task} has no model to run on until you pick one.";
            alerts.Add(new AiAlertView("model_gone", provider.Id, $"{gone.Label} is no longer on {provider.Name}", detail, "Pick a model", Since(gone.GoneAt.Value)));
        }

        return alerts;
    }

    private static string CodeOf(ProviderStatus status) => status switch
    {
        ProviderStatus.Unreachable => "provider_unreachable",
        ProviderStatus.KeyRefused => "key_refused",
        _ => "no_credit",
    };

    private static string TitleOf(LlmProvider provider) => provider.Status switch
    {
        ProviderStatus.Unreachable => $"{provider.Name} is unreachable",
        ProviderStatus.KeyRefused => $"{provider.Name} refused the server's key",
        _ => $"No {provider.Name} credit left",
    };

    private static string ActionOf(LlmProvider provider) => provider.Status switch
    {
        ProviderStatus.Unreachable => "Check the server",
        ProviderStatus.KeyRefused => "Replace key",
        _ => $"Top up on {provider.Name}",
    };

    private static string WaitingDetail(int waiting) => waiting switch
    {
        0 => "Nothing is waiting right now.",
        1 => "1 recording waits and retries every 5 minutes.",
        _ => $"{waiting} recordings wait and retry every 5 minutes.",
    };

    // "Since 08:12" for today, "Since 4 Dec" for an earlier day. UTC, like the other AI labels.
    private string Since(DateTimeOffset at)
    {
        var utc = at.ToUniversalTime();
        return utc.Date == clock.GetUtcNow().UtcDateTime.Date
            ? "Since " + utc.ToString("HH:mm", CultureInfo.InvariantCulture)
            : "Since " + utc.ToString("d MMM", CultureInfo.InvariantCulture);
    }

    private sealed record Waiter(Guid ProviderId, Guid RecordingId);
}
