using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Setup;

namespace ScribeWorks.WebApi.Features.Accounts.SignUp;

// How new people get in (C1, D12). A part set by SCRIBEWORKS_SIGNUP_ENABLED or SCRIBEWORKS_ALLOWED_DOMAINS comes from the
// environment and is locked; any other part is what an admin saved, else approval and no domains. The environment is read on every
// call, so a configuration source added after startup (a test override included) is honoured.
[RegisterPerRequest]
public sealed class SignUpSettings(IConfiguration configuration, SignUpLocks locks, AppDbContext db)
{
    public const string SIGNUP_ENABLED_KEY = "SCRIBEWORKS_SIGNUP_ENABLED";

    public const string ALLOWED_DOMAINS_KEY = "SCRIBEWORKS_ALLOWED_DOMAINS";

    public const string MODE_APPROVAL = "approval";

    public const string MODE_INVITE_ONLY = "invite_only";

    public async Task<SignUpState> GetAsync()
    {
        var stored = await db.ServerSettings.AsNoTracking()
            .Where(s => s.Id == ServerSettings.ROW_ID)
            .Select(s => new { s.SignUpMode, s.AllowedDomains })
            .SingleAsync();
        return new SignUpState(
            locks.ModeLocked ? EnvironmentMode() : stored.SignUpMode ?? MODE_APPROVAL,
            locks.DomainsLocked ? Domains(configuration[ALLOWED_DOMAINS_KEY]) : Domains(stored.AllowedDomains),
            locks.ModeLocked,
            locks.DomainsLocked,
            stored.SignUpMode != null || stored.AllowedDomains != null);
    }

    // Stores the parts the environment doesn't set. The caller has already validated both and refused a change to a locked part.
    public async Task SaveAsync(string mode, IReadOnlyList<string> domains)
    {
        var row = await db.ServerSettings.SingleAsync(s => s.Id == ServerSettings.ROW_ID);
        if (!locks.ModeLocked)
        {
            row.SignUpMode = mode;
        }
        if (!locks.DomainsLocked)
        {
            row.AllowedDomains = string.Join(',', domains);
        }
        await db.SaveChangesAsync();
    }

    // "invite_only" when SIGNUP_ENABLED is false; anything else is "approval".
    private string EnvironmentMode()
        => string.Equals(configuration[SIGNUP_ENABLED_KEY]?.Trim(), "false", StringComparison.OrdinalIgnoreCase)
            ? MODE_INVITE_ONLY
            : MODE_APPROVAL;

    // Comma-separated, trimmed, lowercased; empty entries dropped.
    private static List<string> Domains(string? list)
        => [.. (list ?? string.Empty)
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(d => d.ToLowerInvariant())
            .Distinct()];
}
