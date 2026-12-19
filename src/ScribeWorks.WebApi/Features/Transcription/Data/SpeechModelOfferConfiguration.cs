using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ScribeWorks.WebApi.Features.Transcription.Data;

// The SpeechModelOffers table. A cloud offer names its provider by id with no foreign key: a provider can be removed while
// the offer stays as a record. SQLite ignores a column's length, so the limits are checks.
public sealed class SpeechModelOfferConfiguration : IEntityTypeConfiguration<SpeechModelOffer>
{
    public void Configure(EntityTypeBuilder<SpeechModelOffer> offer)
    {
        offer.ToTable("SpeechModelOffers", table =>
        {
            table.HasCheckConstraint("CK_SpeechModelOffers_Ref_Length", $"length(\"Ref\") <= {SpeechModelOffer.REF_MAX}");
            table.HasCheckConstraint("CK_SpeechModelOffers_ModelId_Length", $"length(\"ModelId\") <= {SpeechModelOffer.MODEL_ID_MAX}");
            table.HasCheckConstraint("CK_SpeechModelOffers_Label_Length", $"length(\"Label\") <= {SpeechModelOffer.LABEL_MAX}");
        });
        offer.HasKey(o => o.Ref);
        offer.Property(o => o.Ref).HasMaxLength(SpeechModelOffer.REF_MAX).ValueGeneratedNever();
        offer.Property(o => o.ModelId).HasMaxLength(SpeechModelOffer.MODEL_ID_MAX);
        offer.Property(o => o.Label).HasMaxLength(SpeechModelOffer.LABEL_MAX);
        offer.Property(o => o.PriceLabel).HasMaxLength(SpeechModelOffer.LABEL_MAX);
    }
}
