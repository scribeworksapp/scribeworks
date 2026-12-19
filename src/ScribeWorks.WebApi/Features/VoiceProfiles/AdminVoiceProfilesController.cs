using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.VoiceProfiles.Admin;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Features.VoiceProfiles.Shared;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;

namespace ScribeWorks.WebApi.Features.VoiceProfiles;

// The server-wide switch for voice profiles (V2). Admins only.
[Route("api/admin/voice-profiles")]
[Authorize(Policy = AdminPolicy.NAME)]
public class AdminVoiceProfilesController(IVoiceAdmin admin, ISharedVoiceAdmin sharedAdmin) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<AdminVoiceView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<AdminVoiceView> Get() => admin.GetAsync();

    [HttpPut]
    [ProducesResponseType<AdminVoiceView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<AdminVoiceView> Put(AdminVoiceRequest request) => admin.SetAsync(request);

    [HttpPut("shared")]
    [ProducesResponseType<AdminVoiceView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<AdminVoiceView> PutShared(AdminSharedRequest request) => sharedAdmin.SetAsync(request);
}
