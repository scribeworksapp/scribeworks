namespace ScribeWorks.WebApi.Features.SummaryTemplates;

public static class BuiltInTemplateSeedingStartup
{
    public static bool SeedUnderMigrationAdvisoryLock { get; set; } = true;

    public static BuiltInTemplateSeedingSynchronization? TestSynchronization { get; set; }

    public static Func<CancellationToken, Task>? OnBeforeMigrationAdvisoryLockAsync { get; set; }
}