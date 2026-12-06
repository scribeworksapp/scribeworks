namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>GET /api/webhooks/notices (H5).</summary>
public record NoticesView(
    IReadOnlyList<NoticeView> Notices);
