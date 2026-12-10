using System.Net;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.VoiceProfiles.Admin;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Admin;

// D38: rejecting a person deletes their print at once, with no sweep round.
[TestFixture]
public class ForgetTests : AdminFixture
{
    [Test]
    public async Task Reject_ThroughPeople_ShouldDeleteThePrintAtOnceAndWriteRemovedWithAccount()
    {
        await Voice.SetSwitchAsync(on: true, months: 12, policyUrl: POLICY_URL);
        var email = await EnrolledAsync("reject-forget@example.test");
        await Voice.SeedChunkAsync(email, (await Voice.ReadVoiceAsync(email)).Profile!.ConsentId, 1, PRINT, 8000);
        var id = await IdOfAsync(email);

        var response = await Client.PostAsync($"/api/admin/people/{id}/reject", null);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var read = await Voice.ReadVoiceAsync(email);
        read.Profile.ShouldBeNull();
        read.Chunks.ShouldBeEmpty();
        read.Events.Count(e => e.Kind == VoiceEventKind.RemovedWithAccount).ShouldBe(1);
        AccountChangedCount(id).ShouldBeGreaterThan(0);
    }

    [Test]
    public async Task Forget_WithNoProfile_ShouldWriteNothing()
    {
        var email = await TestUsers.ApprovedAsync("forget-none@example.test");
        var id = await IdOfAsync(email);
        var told = AccountChangedCount(id);

        await ForgetAsync(id);

        (await Voice.ReadVoiceAsync(email)).Events.ShouldBeEmpty();
        AccountChangedCount(id).ShouldBe(told);
    }

    [Test]
    public async Task Forget_Twice_ShouldWriteOneEvent()
    {
        var email = await EnrolledAsync("forget-twice@example.test");
        var id = await IdOfAsync(email);
        var told = AccountChangedCount(id);

        await ForgetAsync(id);
        await ForgetAsync(id);

        var read = await Voice.ReadVoiceAsync(email);
        read.Profile.ShouldBeNull();
        read.Events.Count(e => e.Kind == VoiceEventKind.RemovedWithAccount).ShouldBe(1);
        AccountChangedCount(id).ShouldBe(told + 1);
    }

    private async Task ForgetAsync(Guid userId)
    {
        using var scope = Factory.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<IVoiceErasure>().ForgetUserAsync(userId);
    }
}
