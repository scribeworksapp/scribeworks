using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Accounts;

namespace ScribeWorks.WebApi.Tests.Accounts;

// D31: the helper writes at most once a day.
[TestFixture]
public class LastSeenThrottleTests : ApiTestFixture
{
    [Test]
    public async Task Touch_TwiceInADay_ShouldWriteOnce()
    {
        const string email = "seen.throttle@example.test";
        var id = await IdOfAsync(email);
        var first = Clock.GetUtcNow();
        await TouchAsync(id);
        Clock.Advance(TimeSpan.FromHours(23));

        await TouchAsync(id);

        (await LastSeenRead.OfAsync(this, email)).ShouldBe(first);
    }

    [Test]
    public async Task Touch_AfterADay_ShouldMove()
    {
        const string email = "seen.moves@example.test";
        var id = await IdOfAsync(email);
        await TouchAsync(id);
        Clock.Advance(TimeSpan.FromDays(1));

        await TouchAsync(id);

        (await LastSeenRead.OfAsync(this, email)).ShouldBe(Clock.GetUtcNow());
    }

    [Test]
    public async Task Touch_WhenThePersonIsUnknown_ShouldNotThrow()
    {
        await Should.NotThrowAsync(() => TouchAsync(Guid.NewGuid()));
    }

    private async Task<Guid> IdOfAsync(string email)
    {
        await TestUsers.ApprovedAsync(email);
        await LastSeenRead.ClearAsync(this, email);
        using var scope = Factory.Services.CreateScope();
        return (await scope.ServiceProvider.GetRequiredService<IUserAccounts>().FindByEmailAsync(email))!.Id;
    }

    private async Task TouchAsync(Guid id)
    {
        using var scope = Factory.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<ILastSeen>().TouchAsync(id);
    }
}
