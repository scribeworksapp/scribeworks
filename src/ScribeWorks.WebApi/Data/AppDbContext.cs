using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Accounts.Invites.Data;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Backups.Data;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Agents.Activity;
using ScribeWorks.WebApi.Features.Agents.Connections;
using ScribeWorks.WebApi.Features.Agents.OAuth.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.DeviceSessions.Data;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Recordings.Sharing.Data;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Tags.Data;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Features.Webhooks.Data;

namespace ScribeWorks.WebApi.Data;

public class AppDbContext(DbContextOptions options) : DbContext(options)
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

    public DbSet<LlmProvider> LlmProviders => Set<LlmProvider>();

    public DbSet<LlmModel> LlmModels => Set<LlmModel>();

    public DbSet<LlmTaskSetting> LlmTaskSettings => Set<LlmTaskSetting>();

    public DbSet<LlmCall> LlmCalls => Set<LlmCall>();

    public DbSet<Invite> Invites => Set<Invite>();

    public DbSet<RecordingShare> RecordingShares => Set<RecordingShare>();

    public DbSet<Speaker> Speakers => Set<Speaker>();

    public DbSet<RecordingSpeakerTurn> RecordingSpeakerTurns => Set<RecordingSpeakerTurn>();

    public DbSet<Webhook> Webhooks => Set<Webhook>();

    public DbSet<WebhookDelivery> WebhookDeliveries => Set<WebhookDelivery>();

    public DbSet<WebhookAttempt> WebhookAttempts => Set<WebhookAttempt>();

    public DbSet<WebhookNotice> WebhookNotices => Set<WebhookNotice>();

    public DbSet<OAuthClientRow> OAuthClients => Set<OAuthClientRow>();

    public DbSet<OAuthRequestRow> OAuthRequests => Set<OAuthRequestRow>();

    public DbSet<OAuthCodeRow> OAuthCodes => Set<OAuthCodeRow>();

    public DbSet<AgentConnection> AgentConnections => Set<AgentConnection>();

    public DbSet<AgentTokenRow> AgentTokens => Set<AgentTokenRow>();

    public DbSet<AgentActivity> AgentActivity => Set<AgentActivity>();

    public DbSet<ServerSettings> ServerSettings => Set<ServerSettings>();

    public DbSet<VoiceProfile> VoiceProfiles => Set<VoiceProfile>();

    public DbSet<VoiceEnrolmentChunk> VoiceEnrolmentChunks => Set<VoiceEnrolmentChunk>();

    public DbSet<VoiceEvent> VoiceEvents => Set<VoiceEvent>();

    public DbSet<PhoneVoiceCopy> PhoneVoiceCopies => Set<PhoneVoiceCopy>();

    public DbSet<VoiceDecline> VoiceDeclines => Set<VoiceDecline>();

    public DbSet<TranscriptionRun> TranscriptionRuns => Set<TranscriptionRun>();

    public DbSet<TranscriptCorrection> TranscriptCorrections => Set<TranscriptCorrection>();

    public DbSet<Tag> Tags => Set<Tag>();

    public DbSet<RecordingTag> RecordingTags => Set<RecordingTag>();

    public DbSet<SpeechModelOffer> SpeechModelOffers => Set<SpeechModelOffer>();

    public DbSet<CloudSpeechConsent> CloudSpeechConsents => Set<CloudSpeechConsent>();

    public DbSet<BackupSettingsRow> BackupSettings => Set<BackupSettingsRow>();

    public DbSet<BackupRunRow> BackupRuns => Set<BackupRunRow>();

    // SQLite can't compare or order its default DateTimeOffset text, so every instant is stored as UTC ticks (INTEGER),
    // which it can: expiry filters and sorts then run in SQL.
    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder)
    {
        configurationBuilder.Properties<DateTimeOffset>().HaveConversion<UtcTicksConverter>();
        configurationBuilder.Properties<DateTimeOffset?>().HaveConversion<NullableUtcTicksConverter>();
    }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasAnnotation(DatabaseProviders.ProviderAnnotation, DatabaseProviders.Sqlite);
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);
    }
}
