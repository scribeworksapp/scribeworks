using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.VoiceProfiles.Admin;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles;

// D38: rejecting a person asks the voice service to forget them. The recording erasure stands in for the real one.
[TestFixture]
public class ForgetOnRejectTests : VoiceApiFixture
{
    private readonly RecordingVoiceErasure _erasure = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices?.Invoke(services);
        services.AddSingleton<IVoiceErasure>(_erasure);
    };

    [Test]
    public async Task Reject_ShouldForgetThePersonsVoice()
    {
        await TestUsers.ApprovedAsync("to-forget@example.test");
        var id = await IdOfAsync("to-forget@example.test");

        var response = await Client.PostAsync($"/api/admin/people/{id}/reject", null);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        _erasure.Forgotten.ShouldContain(id);
    }

    [Test]
    public async Task Reject_OfYourself_ShouldForgetNothing()
    {
        var id = await IdOfAsync("admin@example.test");
        var before = _erasure.Forgotten.Count;

        var response = await Client.PostAsync($"/api/admin/people/{id}/reject", null);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        _erasure.Forgotten.Count.ShouldBe(before);
        _erasure.Forgotten.ShouldNotContain(id);
    }

    private async Task<Guid> IdOfAsync(string email)
    {
        var body = (await Client.GetFromJsonAsync<JsonNode>("/api/admin/people"))!;
        var row = body["people"]!.AsArray().Single(r => r!["email"]!.GetValue<string>() == email)!;
        return Guid.Parse(row["id"]!.GetValue<string>());
    }
}
