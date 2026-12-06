namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>One notice that a webhook was turned off (H5).</summary>
public record NoticeView(
    Guid Id,
    string Title,
    string Text,
    string LogUrl);
