using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

/// <summary>The Test it verdict: Strength is "strong", "ok" or "weak"; Label is "Strong match", "OK match" or "Weak match".</summary>
public record TestResult([param: PhoneValues("strong", "ok", "weak")] string Strength, string Label);
