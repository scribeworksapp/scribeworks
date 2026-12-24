using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Features.Accounts;

namespace ScribeWorks.WebApi.Features.Transcription.Data;

// The CloudSpeechConsents table. People are never deleted, so the user key is Restrict. The provider has no foreign key:
// providers are soft-deleted, and a consent is a record of what the person agreed to.
public sealed class CloudSpeechConsentConfiguration : IEntityTypeConfiguration<CloudSpeechConsent>
{
    public void Configure(EntityTypeBuilder<CloudSpeechConsent> consent)
    {
        consent.ToTable("CloudSpeechConsents");
        consent.HasKey(c => new { c.UserId, c.ProviderId });
        consent.HasOne<User>().WithMany().HasForeignKey(c => c.UserId).OnDelete(DeleteBehavior.Restrict);
    }
}
