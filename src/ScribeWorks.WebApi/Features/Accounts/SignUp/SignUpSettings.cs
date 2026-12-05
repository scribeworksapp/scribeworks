using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Accounts.SignUp;

// How new people get in (C1), from SCRIBEWORKS_SIGNUP_ENABLED and SCRIBEWORKS_ALLOWED_DOMAINS. Both are read on every call,
// so a configuration source added after startup (a test override included) is honoured.
[RegisterSingleton]
public sealed class SignUpSettings(IConfiguration configuration)
{
    public const string SIGNUP_ENABLED_KEY = "SCRIBEWORKS_SIGNUP_ENABLED";

    public const string ALLOWED_DOMAINS_KEY = "SCRIBEWORKS_ALLOWED_DOMAINS";

    public const string MODE_APPROVAL = "approval";

    public const string MODE_INVITE_ONLY = "invite_only";

    // "invite_only" when SIGNUP_ENABLED is false; anything else, or unset, is "approval".
    public string Mode
        => string.Equals(configuration[SIGNUP_ENABLED_KEY]?.Trim(), "false", StringComparison.OrdinalIgnoreCase)
            ? MODE_INVITE_ONLY
            : MODE_APPROVAL;

    // Comma-separated, trimmed, lowercased; empty entries dropped.
    public IReadOnlyList<string> AllowedDomains
        => [.. (configuration[ALLOWED_DOMAINS_KEY] ?? string.Empty)
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(d => d.ToLowerInvariant())
            .Distinct()];
}
