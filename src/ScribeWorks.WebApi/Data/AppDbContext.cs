using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Accounts.Invites.Data;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.DeviceSessions.Data;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Recordings.Sharing.Data;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Webhooks.Data;

namespace ScribeWorks.WebApi.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();

    public DbSet<DeviceSession> DeviceSessions => Set<DeviceSession>();

    public DbSet<DeviceSignInCode> DeviceSignInCodes => Set<DeviceSignInCode>();

    public DbSet<Recording> Recordings => Set<Recording>();

    public DbSet<RecordingSegment> RecordingSegments => Set<RecordingSegment>();

    public DbSet<SummaryTemplate> SummaryTemplates => Set<SummaryTemplate>();

    public DbSet<SummaryTemplateSection> SummaryTemplateSections => Set<SummaryTemplateSection>();

    public DbSet<Summary> Summaries => Set<Summary>();

    public DbSet<SummaryVersion> SummaryVersions => Set<SummaryVersion>();

    public DbSet<SummaryPart> SummaryParts => Set<SummaryPart>();

    public DbSet<CleanTranscript> CleanTranscripts => Set<CleanTranscript>();

    public DbSet<CleanSegment> CleanSegments => Set<CleanSegment>();

    public DbSet<VocabularyTerm> VocabularyTerms => Set<VocabularyTerm>();

    public DbSet<VocabularyHeardAs> VocabularyHeardAs => Set<VocabularyHeardAs>();

    public DbSet<VocabularyApplication> VocabularyApplications => Set<VocabularyApplication>();

    public DbSet<LlmSettingsRow> LlmSettings => Set<LlmSettingsRow>();

    public DbSet<Invite> Invites => Set<Invite>();

    public DbSet<RecordingShare> RecordingShares => Set<RecordingShare>();

    public DbSet<Speaker> Speakers => Set<Speaker>();

    public DbSet<Webhook> Webhooks => Set<Webhook>();

    public DbSet<WebhookDelivery> WebhookDeliveries => Set<WebhookDelivery>();

    public DbSet<WebhookAttempt> WebhookAttempts => Set<WebhookAttempt>();

    public DbSet<WebhookNotice> WebhookNotices => Set<WebhookNotice>();

    // SQLite can't compare or order its default DateTimeOffset text, so every instant is stored as UTC ticks (INTEGER),
    // which it can: expiry filters and sorts then run in SQL.
    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder)
    {
        configurationBuilder.Properties<DateTimeOffset>().HaveConversion<UtcTicksConverter>();
        configurationBuilder.Properties<DateTimeOffset?>().HaveConversion<NullableUtcTicksConverter>();
    }

    protected override void OnModelCreating(ModelBuilder modelBuilder) =>
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);
}
