using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Matching;

// What the shared matching tests do to the database that VoiceKit has no call for.
public sealed class SharedArrange(IServiceProvider services)
{
    // Lena stops: her profile stays but she no longer signed for everyone's recordings.
    public async Task StopAsync(string email)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var lower = email.ToLowerInvariant();
        var id = await db.Users.AsNoTracking().Where(u => u.Email.ToLower() == lower).Select(u => u.Id).SingleAsync();
        var profile = await db.VoiceProfiles.SingleOrDefaultAsync(p => p.UserId == id);
        if (profile != null)
        {
            profile.SharedConsentId = null;
            await db.SaveChangesAsync();
        }
    }

    // A speaker taken out of the recording (soft, as the app does it).
    public async Task RemoveSpeakerAsync(Guid recordingId, int number)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var speaker = await db.Speakers.SingleAsync(s => s.RecordingId == recordingId && s.Number == number);
        speaker.RemovedAt = scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow();
        await db.SaveChangesAsync();
    }
}

// The voice reader with one thing done after it has read: a test changes the recording while the audio is being read.
public sealed class GatedSpeakerVoiceReader(ISpeakerVoiceReader inner) : ISpeakerVoiceReader
{
    private Func<Task>? _afterRead;

    // Runs once, after the next read, before its voices are returned.
    public void AfterNextRead(Func<Task> change) => Interlocked.Exchange(ref _afterRead, change);

    public async Task<IReadOnlyDictionary<int, ClusterVoice>> VoicesAsync(
        string audioBlobKey, IReadOnlyDictionary<int, IReadOnlyList<SpeakerTurn>> turnsBySpeaker, CancellationToken ct)
    {
        var voices = await inner.VoicesAsync(audioBlobKey, turnsBySpeaker, ct);
        if (Interlocked.Exchange(ref _afterRead, null) is { } change)
        {
            await change();
        }

        return voices;
    }
}

// Every log line the app writes, as text.
public sealed class LoggedLines : ILoggerProvider
{
    private readonly List<string> _lines = [];

    public IReadOnlyList<string> All
    {
        get
        {
            lock (_lines)
            {
                return [.. _lines];
            }
        }
    }

    public ILogger CreateLogger(string categoryName) => new Writer(this);

    public void Dispose()
    {
    }

    private sealed class Writer(LoggedLines owner) : ILogger
    {
        public IDisposable? BeginScope<TState>(TState state)
            where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            lock (owner._lines)
            {
                owner._lines.Add(formatter(state, exception) + exception);
            }
        }
    }
}
