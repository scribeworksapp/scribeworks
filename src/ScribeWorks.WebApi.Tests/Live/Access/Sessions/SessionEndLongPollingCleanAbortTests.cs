using System.Net;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Live.Access;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

// Isolated long-polling session-end abort shape: the first transport poll after the handshake is held before authentication
// while the hub session recheck runs, then that poll is released after the server abort.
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
        _endsBeforeCheck.BindPollHoldSynchronizer(_harness.Sync);
        services.AddSingleton(_harness.Sync);
        services.AddSingleton(_harness.Hub);
        services.AddSingleton<IStartupFilter, LongPollingSessionEndStartupFilter>();
        services.AddSignalR().AddHubOptions<LiveHub>(options => options.AddFilter<LiveHubSessionTestFilter>());
        services.AddSingleton<IHubSessionCheck>(provider =>
            _endsBeforeCheck.Around(new HubSessionCheck(provider.GetRequiredService<IServiceScopeFactory>()), provider));
    };

    [Test]
    public async Task Connect_WhenDeviceSessionEndedJustBeforeOnLongPollingCleanAbort_ShouldCloseCleanlyOrSessionEndedOnHeldPoll()
    {
        var email = await TestUsers.ApprovedAsync("ended-lp-clean@example.test");
        using var person = ClientFor(email);
        var exchange = await SignInPhoneAsync(person);
        var sessionId = Guid.Parse(SessionIdOf(exchange));
        _harness.Hub.Reset();
        _harness.Sync.Disarm();
        _endsBeforeCheck.Arm(sessionId);
        _harness.Sync.ArmHoldPollsAfterClientStarted();
        // Long polling completes the initialization GET and the handshake-reply GET before issuing the next poll; holding earlier prevents StartAsync from finishing.
        _harness.Sync.RequirePassthroughHubLongPollGetsBeforeHold(2);
        _harness.Sync.EnableHoldingAfterStart();
        await using var phone = UnprobedConnection.Create(Factory, SecretOf(exchange), Transport, _harness.Sync);

        await AssertClientConnectedAsync(phone);

        var connectionId = await _harness.Hub.WaitForConnectionIdAsync(HubWait);
        await _harness.Sync.WaitForPollHeldAsync(
            HubWait,
            "the post-handshake transport poll was not held before the hub session recheck");
        await _harness.Hub.WaitForOnConnectedReturnedAsync(connectionId, HubWait);
        _endsBeforeCheck.Ended.ShouldBeTrue();

        await _harness.Hub.WaitForServerAbortAsync(connectionId, HubWait);
        _harness.Sync.ReleaseHeldPoll();

        var closeError = await phone.ClosedAsync();
        AssertAcceptedClose(closeError);
        await AssertServerAbortedWithoutThrowAsync(connectionId);
    }

    private static async Task AssertClientConnectedAsync(UnprobedConnection phone)
    {
        try
        {
            await TaskTimeout.AwaitAsync(
                phone.StartAsync(),
                HubWait,
                "the client never connected: StartAsync did not complete within 10 s");
        }
        catch (Exception ex) when (ex is not TimeoutException)
        {
            throw new AssertionException($"the client never connected: StartAsync failed with {ex.Message}", ex);
        }
    }

    private void AssertAcceptedClose(Exception? closeError)
    {
        if (closeError is null)
        {
            _harness.Sync.HeldPollStatusCode.ShouldBeNull("a clean close must not surface a held-poll 401");
            return;
        }

        var httpEx = closeError.ShouldBeOfType<HttpRequestException>();
        httpEx.StatusCode.ShouldBe(HttpStatusCode.Unauthorized, $"close error was {closeError}");
        _harness.Sync.HeldPollStatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        _harness.Sync.HeldPollError.ShouldBe(DeviceBearerHandler.SESSION_ENDED);
    }

    private async Task AssertServerAbortedWithoutThrowAsync(string connectionId)
    {
        var outcome = await _harness.Hub.WaitForObservationAsync(connectionId, HubWait);
        outcome.OnConnectedThrew.ShouldBeFalse("LiveHub.OnConnectedAsync must abort, not throw");
        (outcome.ServerAborted || outcome.Disconnected).ShouldBeTrue("the server must abort or disconnect the connection");
    }
}
