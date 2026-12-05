using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.DeviceSessions.Data;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;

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

    public DbSet<LlmSettingsRow> LlmSettings => Set<LlmSettingsRow>();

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
