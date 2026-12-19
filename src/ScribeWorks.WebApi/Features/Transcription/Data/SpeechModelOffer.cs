namespace ScribeWorks.WebApi.Features.Transcription.Data;

// A speech model the admin offers, or has added. Key is Ref (local/<id> or cloud/<provider>/<model>). A local model gets its
// row when it is first offered, a cloud model when the admin adds it. At most one row is the default, and it is offered.
// Soft delete only: DeletedAt.
public class SpeechModelOffer
{
    public const int REF_MAX = 300;

    public const int MODEL_ID_MAX = 200;

    public const int LABEL_MAX = 200;

    public required string Ref { get; set; }

    public bool IsCloud { get; set; }

    public Guid? ProviderId { get; set; }

    public required string ModelId { get; set; }

    public required string Label { get; set; }

    public string? PriceLabel { get; set; }

    public bool Offered { get; set; }

    public bool IsDefault { get; set; }

    public DateTimeOffset AddedAt { get; set; }

    public DateTimeOffset? DeletedAt { get; set; }
}
