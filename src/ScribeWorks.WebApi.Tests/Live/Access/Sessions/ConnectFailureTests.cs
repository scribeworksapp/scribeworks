using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Live.Access;

namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

// Contract L3, registration: a connection whose OnConnectedAsync throws after it was registered is not kept. SignalR never
// calls OnDisconnectedAsync for it, so LiveHub has to unregister it itself, or every sweep round would re-check the dead
// connection for good.
[TestFixture(HttpTransportType.WebSockets)]
[TestFixture(HttpTransportType.LongPolling)]
public sealed class ConnectFailureTests(HttpTransportType transport) : LiveSessionsFixture(transport)
{
    private readonly ThrowsOnCheck _throwsOnCheck = new();

    private readonly LongPollingSessionEndSynchronizer _longPollingRace = new();

    private readonly OnConnectedOutcomeFilter _onConnectedOutcome = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.AddSingleton(_throwsOnCheck);
        services.AddSingleton(_longPollingRace);
        services.AddSingleton(_onConnectedOutcome);
        services.AddSingleton<IStartupFilter, LongPollingSessionEndStartupFilter>();
        services.AddSingleton<OnConnectedOutcomeFilter>(_onConnectedOutcome);
        services.Configure<HubOptions<LiveHub>>(options => options.AddFilter<OnConnectedOutcomeFilter>());
        services.AddSingleton<IHubSessionCheck>(provider =>
            _throwsOnCheck.Around(new HubSessionCheck(provider.GetRequiredService<IServiceScopeFactory>()), _longPollingRace));
    };

    // The sweep checks connections in the order they opened, so once a connection opened after the failed one (a person
    // rejected in the meantime) has closed, the round has passed where the failed one would be, and it was never checked.
    [Test]
    public async Task Connect_WhenCheckThrows_ShouldNotKeepTheConnection()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("check-throws@example.test"));
        var exchange = await SignInPhoneAsync(person);
        _throwsOnCheck.Arm(Guid.Parse(SessionIdOf(exchange)));
        await using var phone = UnprobedConnection.Create(Factory, SecretOf(exchange), Transport);
        await phone.StartAsync();
        (await phone.ClosedAsync()).ShouldNotBeNull("a throw in OnConnectedAsync closes the connection with an error");
        _throwsOnCheck.Thrown.ShouldBeTrue();
        var rejected = await TestUsers.ApprovedAsync("rejected-after-failure@example.test");
        await using var marker = await ConnectPersonAsync(rejected);
        await RejectAsync(rejected);

        Clock.Advance(HubSessionSweep.PERIOD);

        await Should.NotThrowAsync(marker.ClosedAsync);
        _throwsOnCheck.ChecksAfterThrow.ShouldBe(0, "the sweep re-checked a connection that failed to open, so it was kept");
    }

    [Test]
    public async Task Connect_WhenCheckThrowsWithLongPollingRacePinned_ShouldStillCloseWithError()
    {
        if (Transport != HttpTransportType.LongPolling)
        {
            Assert.Ignore("Only long polling uses the post-handshake poll synchronizer.");
        }
        using var person = ClientFor(await TestUsers.ApprovedAsync("check-throws-race@example.test"));
        var exchange = await SignInPhoneAsync(person);
        _onConnectedOutcome.Reset();
        _throwsOnCheck.ArmLongPollingRace(_longPollingRace);
        _throwsOnCheck.Arm(Guid.Parse(SessionIdOf(exchange)));
        await using var phone = UnprobedConnection.Create(Factory, SecretOf(exchange), Transport);
        await phone.StartAsync();
        (await phone.ClosedAsync()).ShouldNotBeNull("a throw in OnConnectedAsync closes the connection with an error");
        _throwsOnCheck.Thrown.ShouldBeTrue();
    }
}
