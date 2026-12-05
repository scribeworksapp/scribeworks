using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Webhooks;

// A new signing secret (H3): the new one comes back once, and the old one can keep working for a day.
[TestFixture]
public class RotateTests : WebhooksFixture
{
    [Test]
    public async Task Rotate_WhenKeepingOld_ShouldSayWhenTheOldOneStops()
    {
        var email = await TestUsers.ApprovedAsync("rotate-keep@example.test");
        var client = ClientFor(email);
        var id = await Kit.SeedWebhookAsync(email);

        var response = await client.PostAsJsonAsync($"/api/webhooks/{id}/secret", new RotateSecretRequest(true));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = (await response.Content.ReadFromJsonAsync<JsonNode>())!;
        ContractShape.AssertMatches(body, "webhooks/webhook-secret.json");
        var secret = body["secret"]!.GetValue<string>();
        secret.ShouldStartWith("whsec_");
        secret.ShouldNotBe(WebhookKit.SECRET);
        var read = await client.GetAsync($"/api/webhooks/{id}");
        var text = await read.Content.ReadAsStringAsync();
        text.ShouldNotContain(secret);
        var view = JsonNode.Parse(text)!;
        view["oldSecretStopsLabel"]!.GetValue<string>().ShouldBe("Old secret stops working " + ScribeWorks.WebApi.Features.Webhooks.WebhookLabels.Time(Clock.GetUtcNow().AddHours(24)));
        view["secretHint"]!.GetValue<string>().ShouldBe("whsec_••••" + secret[^4..]);
        (await Kit.WebhookAsync(id)).OldSecretProtected.ShouldNotBeNull();
    }

    [Test]
    public async Task Rotate_WhenNotKeeping_ShouldHaveNoOldSecret()
    {
        var email = await TestUsers.ApprovedAsync("rotate-drop@example.test");
        var client = ClientFor(email);
        var id = await Kit.SeedWebhookAsync(email, w =>
        {
            w.OldSecretProtected = w.SecretProtected;
            w.OldSecretUntil = Clock.GetUtcNow().AddHours(5);
        });

        (await client.PostAsJsonAsync($"/api/webhooks/{id}/secret", new RotateSecretRequest(false))).StatusCode.ShouldBe(HttpStatusCode.OK);

        var view = (await (await client.GetAsync($"/api/webhooks/{id}")).Content.ReadFromJsonAsync<WebhookEditView>())!;
        view.OldSecretStopsLabel.ShouldBeNull();
        var saved = await Kit.WebhookAsync(id);
        saved.OldSecretProtected.ShouldBeNull();
        saved.OldSecretUntil.ShouldBeNull();
    }

    [Test]
    public async Task Rotate_WhenOldSecretHasStopped_ShouldShowNoLabel()
    {
        var email = await TestUsers.ApprovedAsync("rotate-expired@example.test");
        var id = await Kit.SeedWebhookAsync(email, w =>
        {
            w.OldSecretProtected = w.SecretProtected;
            w.OldSecretUntil = Clock.GetUtcNow().AddMinutes(-1);
        });

        var view = (await (await ClientFor(email).GetAsync($"/api/webhooks/{id}")).Content.ReadFromJsonAsync<WebhookEditView>())!;

        view.OldSecretStopsLabel.ShouldBeNull();
    }

    [Test]
    public async Task Rotate_WhenSomeoneElses_ShouldBe404()
    {
        var owner = await TestUsers.ApprovedAsync("rotate-owner@example.test");
        var other = await TestUsers.ApprovedAsync("rotate-other@example.test");
        var id = await Kit.SeedWebhookAsync(owner);

        (await ClientFor(other).PostAsJsonAsync($"/api/webhooks/{id}/secret", new RotateSecretRequest(true))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Rotate_WhenKeepOldIsMissing_ShouldBe400()
    {
        var email = await TestUsers.ApprovedAsync("rotate-missing@example.test");
        var id = await Kit.SeedWebhookAsync(email);

        (await ClientFor(email).PostAsJsonAsync($"/api/webhooks/{id}/secret", new { })).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }
}
