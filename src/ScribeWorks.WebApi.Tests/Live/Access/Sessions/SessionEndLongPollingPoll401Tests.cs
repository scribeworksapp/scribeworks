using System.Net;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

// Isolated app instance for the long-polling 401-forced session-end shape (separate from clean-abort tests in SessionEndTests).
public sealed class SessionEndLongPollingPoll401Tests() : LiveSessionsFixture(HttpTransportType.LongPolling)
{
    private static readonly TimeSpan HubWait = TimeSpan.FromSeconds(10);

    private readonly LongPollingSessionEndSynchronizer _longPollingSync = new();

    private readonly LiveHubSessionTestFilter _hubFilter = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.AddSingleton(_longPollingSync);
        services.AddSingleton(_hubFilter);
        services.AddSingleton<IStartupFilter, LongPollingSessionEndStartupFilter>();
        services.AddSignalR().AddHubOptions<LiveHub>(options => options.AddFilter<LiveHubSessionTestFilter>());
    };

    [Test]
    public async Task Connect_WhenDeviceSessionEndedJustBeforeOnLongPollingPoll401_ShouldCloseWithSessionEnded()
    {
        var email = await TestUsers.ApprovedAsync("ended-lp-401@example.test");
        using var person = ClientFor(email);
        var exchange = await SignInPhoneAsync(person);
        _hubFilter.Reset();
        _longPollingSync.Disarm();
        await using var phone = UnprobedConnection.Create(Factory, SecretOf(exchange), Transport, _longPollingSync);

        await phone.StartAsync();
        var connectionId = await _hubFilter.WaitForConnectionIdAsync(HubWait);
        await _hubFilter.WaitForOnConnectedReturnedAsync(connectionId, HubWait);

        _longPollingSync.ArmHoldPollsAfterClientStarted();
        _longPollingSync.EnableHoldingAfterStart();
        _longPollingSync.BeginAwaitingFlushPollComplete();
        _longPollingSync.MarkFlushMessageSent();
        await LiveEvents.ToPersonAsync(await IdOfAsync(email), new AccountChanged());
        await _longPollingSync.WaitForFlushPollCompleteAsync(HubWait);
        await _longPollingSync.WaitForPollHeldAsync(HubWait);

        (await person.DeleteAsync($"/api/auth/device-sessions/{SessionIdOf(exchange)}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        await _hubFilter.WaitForServerAbortAsync(connectionId, HubWait);
        _longPollingSync.ReleaseHeldPoll();

        var closeError = await phone.ClosedAsync();

        _longPollingSync.HeldPollStatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        _longPollingSync.HeldPollError.ShouldBe(DeviceBearerHandler.SESSION_ENDED);
        var httpEx = closeError.ShouldBeOfType<HttpRequestException>();
        httpEx.StatusCode.ShouldBe(HttpStatusCode.Unauthorized, $"close error was {closeError}");
    }
}
