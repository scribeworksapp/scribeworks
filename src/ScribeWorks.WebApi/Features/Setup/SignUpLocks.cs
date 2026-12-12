using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Accounts.SignUp;

namespace ScribeWorks.WebApi.Features.Setup;

// Which parts of sign-up the environment sets (D12). A variable that is set locks its part. Read on every call, like SignUpSettings.
[RegisterSingleton]
public sealed class SignUpLocks(IConfiguration configuration)
{
    public bool ModeLocked => !string.IsNullOrWhiteSpace(configuration[SignUpSettings.SIGNUP_ENABLED_KEY]);

    public bool DomainsLocked => !string.IsNullOrWhiteSpace(configuration[SignUpSettings.ALLOWED_DOMAINS_KEY]);
}
