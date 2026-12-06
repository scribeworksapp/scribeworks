using System.Net;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

// Isolated app instance for the long-polling 401-forced session-end shape (separate from clean-abort tests in SessionEndTests).
[NonParallelizable]
public sealed class SessionEndLongPollingPoll401Tests() : LiveSessionsFixture(HttpTransportType.LongPolling)
{
    private static readonly TimeSpan HubWait = TimeSpan.FromSeconds(10);

    private readonly (LongPollingSessionEndSynchronizer Sync, LiveHubSessionTestFilter Hub) _harness = CreateHarness();

    private static (LongPollingSessionEndSynchronizer Sync, LiveHubSessionTestFilter Hub) CreateHarness()
    {
        var sync = new LongPollingSessionEndSynchronizer();
        return (sync, new LiveHubSessionTestFilter(sync));
    }

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.AddSingleton(_harness.Sync);
        services.AddSingleton(_harness.Hub);
        services.AddSingleton<IStartupFilter, LongPollingSessionEndStartupFilter>();
        services.AddSignalR().AddHubOptions<LiveHub>(options => options.AddFilter<LiveHubSessionTestFilter>());
    };

    [Test]
    public async Task Connect_WhenDeviceSessionEndedJustBeforeOnLongPollingPoll401_ShouldCloseWithSessionEnded()
    {
        var email = await TestUsers.ApprovedAsync("ended-lp-401@example.test");
        using var person = ClientFor(email);
        var exchange = await SignInPhoneAsync(person);
        _harness.Hub.Reset();
        _harness.Sync.Disarm();
        await using var phone = UnprobedConnection.Create(Factory, SecretOf(exchange), Transport, _harness.Sync);

        await phone.StartAsync();
        var connectionId = await _harness.Hub.WaitForConnectionIdAsync(HubWait);
        await _harness.Hub.WaitForOnConnectedReturnedAsync(connectionId, HubWait);

        _harness.Sync.ArmHoldPollsAfterClientStarted();
        _harness.Sync.EnableHoldingAfterStart();
        _harness.Sync.BeginAwaitingFlushPollComplete();
        _harness.Sync.MarkFlushMessageSent();
        await LiveEvents.ToPersonAsync(await IdOfAsync(email), new AccountChanged());
        await _harness.Sync.WaitForFlushPollCompleteAsync(HubWait);
        await _harness.Sync.WaitForPollHeldAsync(HubWait);

        (await person.DeleteAsync($"/api/auth/device-sessions/{SessionIdOf(exchange)}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        await _harness.Hub.WaitForServerAbortAsync(connectionId, HubWait);
        _harness.Sync.ReleaseHeldPoll();

        var closeError = await phone.ClosedAsync();

        _harness.Sync.HeldPollStatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        _harness.Sync.HeldPollError.ShouldBe(DeviceBearerHandler.SESSION_ENDED);
        var httpEx = closeError.ShouldBeOfType<HttpRequestException>();
        httpEx.StatusCode.ShouldBe(HttpStatusCode.Unauthorized, $"close error was {closeError}");
    }
}
