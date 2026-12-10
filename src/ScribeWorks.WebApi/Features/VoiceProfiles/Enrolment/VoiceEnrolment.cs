using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Features.VoiceProfiles.Page;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Enrolment;

// Making a profile: sign the consent, read three passage parts, create it, then try it.
public interface IVoiceEnrolment
{
    Task<ConsentResponse> ConsentAsync(ConsentRequest request);

    // The body is raw audio. The content type is passed as the client sent it (null when it sent none).
    Task<ChunkResult> ChunkAsync(Guid consentId, int step, Stream body, string? contentType, CancellationToken ct);

    Task<VoiceProfilePage> CreateAsync(CreateProfileRequest request);

    Task<TestResult> TestAsync(Stream body, string? contentType, CancellationToken ct);
}

#pragma warning disable S1135 // the plan asks for a plain TODO on every stub
// TODO: record the consent event, check and keep each part, make the profile from the parts, and score a test clip.
#pragma warning restore S1135
[RegisterPerRequest(For = typeof(IVoiceEnrolment))]
public sealed class VoiceEnrolment(IVoiceProfiles profiles) : IVoiceEnrolment
{
    public Task<ConsentResponse> ConsentAsync(ConsentRequest request)
        => Task.FromResult(new ConsentResponse(Guid.Parse("6f1c2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f")));

    public Task<ChunkResult> ChunkAsync(Guid consentId, int step, Stream body, string? contentType, CancellationToken ct)
        => Task.FromResult(new ChunkResult(1, true, null, null, 9400, 9400, 30000, 20000, false));

    public Task<VoiceProfilePage> CreateAsync(CreateProfileRequest request) => profiles.GetAsync();

    public Task<TestResult> TestAsync(Stream body, string? contentType, CancellationToken ct)
        => Task.FromResult(new TestResult("strong", "Strong match"));
}
