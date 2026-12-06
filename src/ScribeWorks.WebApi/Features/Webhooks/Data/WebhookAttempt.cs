namespace ScribeWorks.WebApi.Features.Webhooks.Data;

// One try of a delivery, with what was sent and what came back.
public class WebhookAttempt
{
    public Guid Id { get; set; }

    public required string DeliveryId { get; set; }

    public int Number { get; set; }

    public DateTimeOffset At { get; set; }

    // Where this try was sent.
    public required string Url { get; set; }

    public int? StatusCode { get; set; }

    // "timeout", "connection refused" and so on.
    public string? Error { get; set; }

    public long DurationMs { get; set; }

    // One "name: value" per line.
    public required string RequestHeaders { get; set; }

    public string? ResponseHeaders { get; set; }

    // The first 4 KB.
    public string? ResponseBody { get; set; }

    public bool IsRedelivery { get; set; }
}
