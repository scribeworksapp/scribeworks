using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;

namespace ScribeWorks.WebApi.Features.Accounts.SignUp;

// Who can join (K6, D12): the sign-up mode and allowed domains an admin sees and changes, from the phone's setup and the web's People page.
[Route("api/admin/sign-up")]
[Authorize(Policy = AdminPolicy.NAME)]
public partial class SignUpAdminController(SignUpSettings settings) : ApiControllerBase
{
    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpGet]
    [ProducesResponseType<SignUpSettingsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public async Task<SignUpSettingsView> Get() => ViewOf(await settings.GetAsync());

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpPut]
    [ProducesResponseType<SignUpSettingsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<SignUpSettingsView> Put(SignUpSettingsRequest request)
    {
        var mode = request.Mode is SignUpSettings.MODE_APPROVAL or SignUpSettings.MODE_INVITE_ONLY
            ? request.Mode
            : throw new BadRequestException("invalid_mode", "mode");
        var domains = DomainsOf(request.AllowedDomains);
        var current = await settings.GetAsync();
        if ((current.ModeLocked && mode != current.Mode) || (current.DomainsLocked && !domains.ToHashSet().SetEquals(current.AllowedDomains)))
        {
            throw new ConflictException("locked_by_environment");
        }

        await settings.SaveAsync(mode, domains);
        return ViewOf(await settings.GetAsync());
    }

    private static SignUpSettingsView ViewOf(SignUpState state) => new(state.Mode, state.AllowedDomains, state.ModeLocked, state.DomainsLocked);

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
