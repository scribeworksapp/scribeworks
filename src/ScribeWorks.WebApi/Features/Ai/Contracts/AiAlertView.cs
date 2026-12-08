namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>One banner for admins (L3). Code is provider_unreachable, key_refused, no_credit or model_gone.</summary>
public record AiAlertView(string Code, Guid? ProviderId, string Title, string Detail, string? ActionLabel, string Since);
