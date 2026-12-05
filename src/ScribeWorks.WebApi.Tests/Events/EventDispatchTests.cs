using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Tests.Recordings;

namespace ScribeWorks.WebApi.Tests.Events;

// The dispatcher's promise (contract H1): one outlet failing never keeps an event from the others.
[TestFixture]
public class EventDispatchTests : RecordingsFixture
{
    private readonly CapturingOutlet _outlet = new();

    // The failing outlet is registered first, so the dispatcher meets it before the capturing one.
    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.AddSingleton<IEventOutlet, ThrowingOutlet>();
        services.AddSingleton<IEventOutlet>(_outlet);
    };

    [SetUp]
    public void ClearCaptured() => _outlet.Clear();

    [Test]
    public async Task Dispatch_WhenAnOutletThrows_ShouldStillReachTheOthers()
    {
        var id = await CreateAsync(Client, NewRequest("dispatch-throws"));

        var transcript = await _outlet.NextAsync();
        var uploaded = await _outlet.NextAsync();

        transcript.Type.ShouldBe(EventTypes.TRANSCRIPT_READY);
        uploaded.Type.ShouldBe(EventTypes.RECORDING_UPLOADED);
        uploaded.RecordingId.ShouldBe(id);
    }

    [Test]
    public async Task Dispatch_WhenAMessageIsUnreadable_ShouldCarryOnWithTheNext()
    {
        await Factory.Services.GetRequiredService<EventQueueProvider>().Current.EnqueueAsync("not json", CancellationToken.None);

        var id = await CreateAsync(Client, NewRequest("dispatch-unreadable") with { AudioFollows = true });

        var next = await _outlet.NextAsync();
        next.Type.ShouldBe(EventTypes.TRANSCRIPT_READY);
        next.RecordingId.ShouldBe(id);
    }
}
