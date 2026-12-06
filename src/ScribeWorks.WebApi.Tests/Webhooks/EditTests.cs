using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Webhooks;

// The edit page and its writes (H3): the blank form, read, create, update, delete and turning a webhook back on.
[TestFixture]
public class EditTests : WebhooksFixture
{
    private const string URL = "https://receiver.example.test/hook";

    private readonly FakePayloadBuilder _payloads = new() { Body = "{ \"sample\": true }" };

    protected override void Swap(IServiceCollection services) => services.Swap<IPayloadBuilder>(_payloads);

    private static WebhookInputRequest Input(
        string name = "Notes",
        string url = URL,
        string scope = "user",
        string[]? events = null,
        bool includeText = false,
        bool active = true)
        => new(name, url, scope, events ?? ["transcript.ready"], includeText, active);

    private async Task<HttpClient> MemberAsync(string email) => ClientFor(await TestUsers.ApprovedAsync(email));

    private static async Task<string> ErrorOf(HttpResponseMessage response) => (await response.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>();

    [Test]
    public async Task Blank_WhenMember_ShouldNotOfferScope()
    {
        var client = await MemberAsync("edit-blank-member@example.test");

        var response = await client.GetAsync("/api/webhooks/new");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = (await response.Content.ReadFromJsonAsync<JsonNode>())!;
        body["canChooseScope"]!.GetValue<bool>().ShouldBeFalse();
        body["scope"]!.GetValue<string>().ShouldBe("user");
        body["id"].ShouldBeNull();
        body["active"]!.GetValue<bool>().ShouldBeTrue();
        body["includeText"]!.GetValue<bool>().ShouldBeFalse();
        body["events"]!.AsArray().Select(e => e!["selected"]!.GetValue<bool>()).ShouldAllBe(selected => !selected);
        ContractShape.AssertMatches(body, "webhooks/webhook-edit-new.json");
    }

    [Test]
    public async Task Blank_WhenAdminAsksForServer_ShouldOfferScopeAndBeServer()
    {
        var body = (await (await Client.GetAsync("/api/webhooks/new?scope=server")).Content.ReadFromJsonAsync<JsonNode>())!;

        body["canChooseScope"]!.GetValue<bool>().ShouldBeTrue();
        body["scope"]!.GetValue<string>().ShouldBe("server");
    }

    [Test]
    public async Task Blank_WhenServerScopeAndNotAdmin_ShouldBe403()
    {
        var client = await MemberAsync("edit-blank-forbidden@example.test");

        (await client.GetAsync("/api/webhooks/new?scope=server")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task Create_WhenValid_ShouldReturnTheSecretOnceAndMatchGolden()
    {
        var client = await MemberAsync("edit-create@example.test");

        var response = await client.PostAsJsonAsync("/api/webhooks", Input(events: ["recording.uploaded", "transcript.ready"]));

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var created = (await response.Content.ReadFromJsonAsync<JsonNode>())!;
        ContractShape.AssertMatches(created, "webhooks/webhook-secret.json");
        var secret = created["secret"]!.GetValue<string>();
        secret.ShouldStartWith("whsec_");
        var id = created["id"]!.GetValue<string>();

        var read = await client.GetAsync($"/api/webhooks/{id}");
        var text = await read.Content.ReadAsStringAsync();
        text.ShouldNotContain(secret);
        var view = JsonNode.Parse(text)!;
        view["secretHint"]!.GetValue<string>().ShouldBe("whsec_••••" + secret[^4..]);
        view["name"]!.GetValue<string>().ShouldBe("Notes");
        view["status"]!["kind"]!.GetValue<string>().ShouldBe("active");
    }

    [Test]
    public async Task Create_WhenPersonalAndPrivateAddress_ShouldBe400WithTheAdminHint()
    {
        Hosts.Map("intranet.example.test", "10.0.0.5");
        var client = await MemberAsync("edit-create-private@example.test");

        var response = await client.PostAsJsonAsync("/api/webhooks", Input(url: "https://intranet.example.test/hook"));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("That address is on a private network. Ask an admin to add it as a server webhook.");
    }

    [Test]
    public async Task Create_WhenServerAndPrivateAddress_ShouldBe201()
    {
        Hosts.Map("server-intranet.example.test", "10.0.0.6");

        var response = await Client.PostAsJsonAsync("/api/webhooks", Input(scope: "server", url: "http://server-intranet.example.test/hook"));

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
    }

    [Test]
    public async Task Create_WhenServerScopeAndNotAdmin_ShouldBe403()
    {
        var client = await MemberAsync("edit-create-forbidden@example.test");

        (await client.PostAsJsonAsync("/api/webhooks", Input(scope: "server"))).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task Create_WhenNoEvents_ShouldBe400()
    {
        var client = await MemberAsync("edit-create-no-events@example.test");

        var response = await client.PostAsJsonAsync("/api/webhooks", Input(events: []));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("Pick at least one event.");
    }

    [Test]
    public async Task Create_WhenUnknownEvent_ShouldBe400()
    {
        var client = await MemberAsync("edit-create-unknown-event@example.test");

        var response = await client.PostAsJsonAsync("/api/webhooks", Input(events: ["transcript.ready", "recording.exploded"]));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("That isn't an event ScribeWorks sends.");
    }

    [Test]
    public async Task Create_WhenNameIsBlank_ShouldBe400()
    {
        var client = await MemberAsync("edit-create-no-name@example.test");

        var response = await client.PostAsJsonAsync("/api/webhooks", Input(name: "  "));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("Give the webhook a name.");
    }

    [TestCase("http://receiver.example.test/hook", "The URL must start with https.")]
    [TestCase("not a url", "That isn't a URL.")]
    public async Task Create_WhenUrlIsWrong_ShouldBe400WithTheSentence(string url, string sentence)
    {
        var client = await MemberAsync("edit-create-bad-url@example.test");

        var response = await client.PostAsJsonAsync("/api/webhooks", Input(url: url));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe(sentence);
    }

    [Test]
    public async Task Create_WhenIncludeTextIsMissing_ShouldBe400()
    {
        var client = await MemberAsync("edit-create-no-include-text@example.test");

        var response = await client.PostAsJsonAsync("/api/webhooks", new { name = "Notes", url = URL, scope = "user", events = new[] { "transcript.ready" }, active = true });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task Get_WhenExisting_ShouldCarryTheSamplesTheBuilderGave()
    {
        var email = await TestUsers.ApprovedAsync("edit-samples@example.test");
        var id = await Kit.SeedWebhookAsync(email);
        _payloads.SetBody("transcript.ready", "{ \"event\": \"transcript\" }");

        var view = (await (await ClientFor(email).GetAsync($"/api/webhooks/{id}")).Content.ReadFromJsonAsync<WebhookEditView>())!;

        view.Samples.Select(s => s.Type).ShouldBe(["recording.uploaded", "transcript.ready", "recording.deleted"]);
        var transcript = view.Samples.Single(s => s.Type == "transcript.ready");
        transcript.WithLinks.ShouldBe("{ \"event\": \"transcript\" }");
        transcript.WithText.ShouldBe("{ \"event\": \"transcript\" }");
        view.Samples.Single(s => s.Type == "recording.deleted").WithLinks.ShouldBe("{ \"sample\": true }");
        _payloads.Samples.ShouldContain(("transcript.ready", false));
        _payloads.Samples.ShouldContain(("transcript.ready", true));
        _payloads.Samples.ShouldNotContain(s => s.Type == "summary.ready");
    }

    [Test]
    public async Task Get_WhenExisting_ShouldMatchGoldenAndGreyOutLaterEvents()
    {
        var email = await TestUsers.ApprovedAsync("edit-golden@example.test");
        var id = await Kit.SeedWebhookAsync(email, w =>
        {
            w.Events = "transcript.ready,summary.ready";
            w.OldSecretProtected = w.SecretProtected;
            w.OldSecretUntil = Clock.GetUtcNow().AddHours(3);
        });
        await Kit.SeedDeliveryAsync(id);
        await Kit.SeedDeliveryAsync(id);

        var body = (await (await ClientFor(email).GetAsync($"/api/webhooks/{id}")).Content.ReadFromJsonAsync<JsonNode>())!;

        ContractShape.AssertMatches(body, "webhooks/webhook-edit.json");
        var events = body["events"]!.AsArray();
        events.Select(e => e!["type"]!.GetValue<string>()).ShouldBe(EventTypes.All);
        var summary = events.Single(e => e!["type"]!.GetValue<string>() == "summary.ready")!;
        summary["available"]!.GetValue<bool>().ShouldBeFalse();
        summary["selected"]!.GetValue<bool>().ShouldBeTrue();
        summary["offLabel"]!.GetValue<string>().ShouldBe("Not on this server yet");
        events.Single(e => e!["type"]!.GetValue<string>() == "transcript.ready")!["selected"]!.GetValue<bool>().ShouldBeTrue();
        events.Single(e => e!["type"]!.GetValue<string>() == "recording.deleted")!["selected"]!.GetValue<bool>().ShouldBeFalse();
        body["deliveriesCount"]!.GetValue<int>().ShouldBe(2);
        body["oldSecretStopsLabel"]!.GetValue<string>().ShouldStartWith("Old secret stops working ");
    }

    [Test]
    public async Task Update_WhenValid_ShouldChangeTheFieldsAndIgnoreScope()
    {
        var email = await TestUsers.ApprovedAsync("edit-update@example.test");
        var id = await Kit.SeedWebhookAsync(email);

        var response = await ClientFor(email).PatchAsJsonAsync($"/api/webhooks/{id}", Input(name: "Renamed", scope: "server", events: ["recording.deleted"], includeText: true, active: false));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = (await response.Content.ReadFromJsonAsync<WebhookEditView>())!;
        view.Name.ShouldBe("Renamed");
        view.Scope.ShouldBe("user");
        view.Status!.Kind.ShouldBe("off");
        var saved = await Kit.WebhookAsync(id);
        saved.Events.ShouldBe("recording.deleted");
        saved.IncludeText.ShouldBeTrue();
        saved.Active.ShouldBeFalse();
        saved.Scope.ShouldBe(ScribeWorks.WebApi.Features.Webhooks.Data.WebhookScope.User);
    }

    [Test]
    public async Task Update_WhenInvalid_ShouldBe400AndChangeNothing()
    {
        var email = await TestUsers.ApprovedAsync("edit-update-invalid@example.test");
        var id = await Kit.SeedWebhookAsync(email);

        var response = await ClientFor(email).PatchAsJsonAsync($"/api/webhooks/{id}", Input(name: "Changed", events: []));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await Kit.WebhookAsync(id)).Name.ShouldBe("My webhook");
    }

    [Test]
    public async Task Update_WhenTurnedOffAndSwitchedOn_ShouldKeepTheTurnOff()
    {
        var email = await TestUsers.ApprovedAsync("edit-update-turned-off@example.test");
        var id = await Kit.SeedWebhookAsync(email, w =>
        {
            w.TurnedOffAt = Clock.GetUtcNow();
            w.ConsecutiveFailures = 10;
        });

        var view = (await (await ClientFor(email).PatchAsJsonAsync($"/api/webhooks/{id}", Input(active: true))).Content.ReadFromJsonAsync<WebhookEditView>())!;

        view.Status!.Kind.ShouldBe("turnedOff");
        (await Kit.WebhookAsync(id)).TurnedOffAt.ShouldNotBeNull();
    }

    [Test]
    public async Task Update_WhenSomeoneElses_ShouldBe404()
    {
        var owner = await TestUsers.ApprovedAsync("edit-update-owner@example.test");
        var other = await TestUsers.ApprovedAsync("edit-update-other@example.test");
        var id = await Kit.SeedWebhookAsync(owner);

        (await ClientFor(other).PatchAsJsonAsync($"/api/webhooks/{id}", Input(name: "Mine now"))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await Kit.WebhookAsync(id)).Name.ShouldBe("My webhook");
    }

    [Test]
    public async Task Delete_WhenMine_ShouldHideItAndKeepTheRow()
    {
        var email = await TestUsers.ApprovedAsync("edit-delete@example.test");
        var client = ClientFor(email);
        var id = await Kit.SeedWebhookAsync(email);

        (await client.DeleteAsync($"/api/webhooks/{id}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await client.GetAsync($"/api/webhooks/{id}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await Kit.WebhookAsync(id)).DeletedAt.ShouldNotBeNull();
    }

    [Test]
    public async Task TurnOn_WhenTurnedOff_ShouldClearTheFailureState()
    {
        var email = await TestUsers.ApprovedAsync("edit-turn-on@example.test");
        var id = await Kit.SeedWebhookAsync(email, w =>
        {
            w.Active = false;
            w.TurnedOffAt = Clock.GetUtcNow();
            w.TurnedOffReason = "10 failed deliveries in a row";
            w.FailingSince = Clock.GetUtcNow();
            w.ConsecutiveFailures = 10;
        });

        (await ClientFor(email).PostAsync($"/api/webhooks/{id}/turn-on", null)).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var saved = await Kit.WebhookAsync(id);
        saved.Active.ShouldBeTrue();
        saved.TurnedOffAt.ShouldBeNull();
        saved.TurnedOffReason.ShouldBeNull();
        saved.FailingSince.ShouldBeNull();
        saved.ConsecutiveFailures.ShouldBe(0);
    }

    [Test]
    public async Task TurnOn_WhenSomeoneElses_ShouldBe404()
    {
        var owner = await TestUsers.ApprovedAsync("edit-turn-on-owner@example.test");
        var other = await TestUsers.ApprovedAsync("edit-turn-on-other@example.test");
        var id = await Kit.SeedWebhookAsync(owner, w => w.TurnedOffAt = Clock.GetUtcNow());

        (await ClientFor(other).PostAsync($"/api/webhooks/{id}/turn-on", null)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await Kit.WebhookAsync(id)).TurnedOffAt.ShouldNotBeNull();
    }
}
