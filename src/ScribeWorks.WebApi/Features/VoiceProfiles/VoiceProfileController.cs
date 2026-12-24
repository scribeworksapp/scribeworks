using System.Text;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Enrolment;
using ScribeWorks.WebApi.Features.VoiceProfiles.Page;
using ScribeWorks.WebApi.Features.VoiceProfiles.Phone;
using ScribeWorks.WebApi.Features.VoiceProfiles.Shared;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity.Device;

namespace ScribeWorks.WebApi.Features.VoiceProfiles;

// The signed-in person's own voice profile (V2). Enrolment calls reply 409 voice_profiles_off while the switch is off.
[Route("api/voice-profile")]
public class VoiceProfileController(
    IVoiceProfiles profiles,
    IVoiceEnrolment enrolment,
    IPhoneVoiceProfile phone,
    ISharedVoice shared,
    VoiceGuard guard) : ApiControllerBase
{
    private const string TEXT_PLAIN = "text/plain; charset=utf-8";

    private const int MAX_PART_BYTES = 5 * 1024 * 1024;

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpGet]
    [ProducesResponseType<VoiceProfilePage>(StatusCodes.Status200OK)]
    public Task<VoiceProfilePage> Get() => profiles.GetAsync();

    [HttpGet("consent-record")]
    [Produces("text/plain")]
    [ProducesResponseType<string>(StatusCodes.Status200OK)]
    public async Task<FileContentResult> GetConsentRecord()
        => File(Encoding.UTF8.GetBytes(await profiles.ConsentRecordAsync()), TEXT_PLAIN, "voice-profile-consent-record.txt");

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpDelete]
    [ProducesResponseType<VoiceProfilePage>(StatusCodes.Status200OK)]
    public Task<VoiceProfilePage> Delete([FromQuery] bool removeNames = false) => profiles.DeleteAsync(removeNames);

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpPost("consent")]
    [ProducesResponseType<ConsentResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<ConsentResponse> PostConsent(ConsentRequest request)
    {
        await guard.RequireOnAsync();
        return await enrolment.ConsentAsync(request);
    }

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpPost("shared-consent")]
    [ProducesResponseType<VoiceProfilePage>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<VoiceProfilePage> PostSharedConsent(SharedConsentRequest request)
    {
        await guard.RequireOnAsync();
        return await shared.SignAsync(request);
    }

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpPost("own-only")]
    [ProducesResponseType<VoiceProfilePage>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<VoiceProfilePage> PostOwnOnly(OwnOnlyRequest request)
    {
        await guard.RequireOnAsync();
        return await shared.OwnOnlyAsync(request);
    }

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [StreamedBody("audio/webm", "audio/ogg", "audio/mp4", "audio/m4a", "audio/wav")]
    [HttpPost("chunks")]
    [RequestSizeLimit(MAX_PART_BYTES)]
    [ProducesResponseType<ChunkResult>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<ChunkResult> PostChunk([FromQuery] Guid consentId, [FromQuery] int step, CancellationToken ct)
    {
        await guard.RequireOnAsync();
        return await enrolment.ChunkAsync(consentId, step, Request.Body, Request.ContentType, ct);
    }

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpPost]
    [ProducesResponseType<VoiceProfilePage>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<VoiceProfilePage> Post(CreateProfileRequest request)
    {
        await guard.RequireOnAsync();
        return await enrolment.CreateAsync(request);
    }

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [StreamedBody("audio/webm", "audio/ogg", "audio/mp4", "audio/m4a", "audio/wav")]
    [HttpPost("test")]
    [RequestSizeLimit(MAX_PART_BYTES)]
    [ProducesResponseType<TestResult>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<TestResult> PostTest(CancellationToken ct)
    {
        await guard.RequireOnAsync();
        return await enrolment.TestAsync(Request.Body, Request.ContentType, ct);
    }

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpGet("phone")]
    [ProducesResponseType<PhoneVoiceProfile>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<PhoneVoiceProfile> GetPhone(string? have)
    {
        RequireDeviceSession();
        return phone.GetAsync(have);
    }

    // The phone route is for a phone's own device session only: a cookie caller has none (404 no_device_session).
    private void RequireDeviceSession()
    {
        if (DeviceSessionClaim.Of(User) == null)
        {
            throw new NotFoundException(VoiceErrors.NO_DEVICE_SESSION);
        }
    }
}
