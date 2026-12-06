using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Live.Access;

namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

// Isolated long-polling clean-abort shape: holds the next poll before auth until server abort completes, so the client
// never authenticates a revoked session on a v1 poll before the hub abort finishes.
[NonParallelizable]
public sealed class SessionEndLongPollingCleanAbortTests() : LiveSessionsFixture(HttpTransportType.LongPolling)
{
    private static readonly TimeSpan HubWait = TimeSpan.FromSeconds(10);

    private readonly EndsSessionBeforeCheck _endsBeforeCheck = new();

    private readonly (LongPollingSessionEndSynchronizer Sync, LiveHubSessionTestFilter Hub) _harness = CreateHarness();

    private static (LongPollingSessionEndSynchronizer Sync, LiveHubSessionTestFilter Hub) CreateHarness()
    {
        var sync = new LongPollingSessionEndSynchronizer();
        return (sync, new LiveHubSessionTestFilter(sync));
    }

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.AddSingleton(_endsBeforeCheck);
        services.AddSingleton(_harness.Sync);
        services.AddSingleton(_harness.Hub);
        services.AddSingleton<IStartupFilter, LongPollingSessionEndStartupFilter>();
        services.AddSignalR().AddHubOptions<LiveHub>(options => options.AddFilter<LiveHubSessionTestFilter>());
        services.AddSingleton<IHubSessionCheck>(provider =>
            _endsBeforeCheck.Around(new HubSessionCheck(provider.GetRequiredService<IServiceScopeFactory>()), provider));
    };

    [Test]
    public async Task Connect_WhenDeviceSessionEndedJustBeforeOnLongPollingCleanAbort_ShouldCloseCleanly()
    {
        var email = await TestUsers.ApprovedAsync("ended-lp-clean@example.test");
        using var person = ClientFor(email);
        var exchange = await SignInPhoneAsync(person);
        var sessionId = Guid.Parse(SessionIdOf(exchange));
        _harness.Hub.Reset();
        _harness.Sync.Disarm();
        _endsBeforeCheck.Arm(sessionId);
        await using var phone = UnprobedConnection.Create(Factory, SecretOf(exchange), Transport, _harness.Sync);

        await phone.StartAsync();
        var connectionId = await _harness.Hub.WaitForConnectionIdAsync(HubWait);
        await _harness.Hub.WaitForOnConnectedReturnedAsync(connectionId, HubWait);
        _endsBeforeCheck.Ended.ShouldBeTrue();

        _harness.Sync.ArmHoldPollsAfterClientStarted();
        _harness.Sync.EnableHoldingAfterStart();
        _harness.Sync.BeginAwaitingFlushPollComplete();
        _harness.Sync.MarkFlushMessageSent();
        await LiveEvents.ToPersonAsync(await IdOfAsync(email), new AccountChanged());
        await _harness.Sync.WaitForFlushPollCompleteAsync(HubWait);
        await _harness.Sync.WaitForPollHeldAsync(HubWait);

        await _harness.Hub.WaitForServerAbortAsync(connectionId, HubWait);
        _harness.Sync.ReleaseHeldPoll();

        (await phone.ClosedAsync()).ShouldBeNull("a server abort closes without a client error");
        await AssertServerAbortedWithoutThrowAsync(connectionId);
    }

    private async Task AssertServerAbortedWithoutThrowAsync(string connectionId)
    {
        var outcome = await _harness.Hub.WaitForObservationAsync(connectionId, HubWait);
        outcome.OnConnectedThrew.ShouldBeFalse("LiveHub.OnConnectedAsync must abort, not throw");
        (outcome.ServerAborted || outcome.Disconnected).ShouldBeTrue("the server must abort or disconnect the connection");
    }
}