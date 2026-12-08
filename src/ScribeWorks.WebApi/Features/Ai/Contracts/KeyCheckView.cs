namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>The reply to Check key (W8).</summary>
public record KeyCheckView(bool Works, string Message, string CreditLabel, string? LimitLabel);
