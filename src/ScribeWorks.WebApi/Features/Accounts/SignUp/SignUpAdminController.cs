using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Setup;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;

namespace ScribeWorks.WebApi.Features.Accounts.SignUp;

// Who can join (K6, D12): the sign-up mode and allowed domains an admin sees and changes, from the phone's setup and the web's People page.
[Route("api/admin/sign-up")]
[Authorize(Policy = AdminPolicy.NAME)]
public partial class SignUpAdminController(SignUpSettings settings, SignUpLocks locks) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<SignUpSettingsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public SignUpSettingsView Get() => new(settings.Mode, settings.AllowedDomains, locks.ModeLocked, locks.DomainsLocked);

    [HttpPut]
    [ProducesResponseType<SignUpSettingsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public SignUpSettingsView Put(SignUpSettingsRequest request)
    {
        var mode = request.Mode is SignUpSettings.MODE_APPROVAL or SignUpSettings.MODE_INVITE_ONLY
            ? request.Mode
            : throw new BadRequestException("invalid_mode", "mode");
        var domains = DomainsOf(request.AllowedDomains);
        if ((locks.ModeLocked && mode != settings.Mode) || (locks.DomainsLocked && !domains.ToHashSet().SetEquals(settings.AllowedDomains)))
        {
            throw new ConflictException("locked_by_environment");
        }

#pragma warning disable S1135 // Planned stand-in: the TODO says what replaces it.
        // TODO: the server stores the mode and domains; until then the request is echoed back and nothing changes.
#pragma warning restore S1135
        return new SignUpSettingsView(mode, domains, locks.ModeLocked, locks.DomainsLocked);
    }

    // Host names, lower-cased and de-duplicated, in the order given.
    private static List<string> DomainsOf(IReadOnlyList<string>? typed)
    {
        var domains = new List<string>();
        foreach (var entry in typed ?? [])
        {
            var domain = entry?.Trim().ToLowerInvariant();
            if (domain == null || !HostName().IsMatch(domain))
            {
                throw new BadRequestException("invalid_domain", "allowedDomains");
            }
            if (!domains.Contains(domain))
            {
                domains.Add(domain);
            }
        }
        return domains;
    }

    [GeneratedRegex(@"^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$")]
    private static partial Regex HostName();
}
