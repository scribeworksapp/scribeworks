using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Tests.DeviceSessions;
using ScribeWorks.WebApi.Tests.Setup;
using ScribeWorks.WebApi.Tests.Summaries.Settings;

namespace ScribeWorks.WebApi.Tests.Ai.Setup;

// D25: quick setup is the one AI write an admin's phone session may make. It sits on the device-session host, which has no AI stubs
// of its own, so the "llm" socket is stubbed here.
[TestFixture]
public class QuickSetupPhoneTests : DeviceSignInFixture
{
    private readonly FakeLlmHandler _llm = new();

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new() { ["llm"] = _llm };

    [Test]
    public async Task QuickSetup_FromAPhoneAdmin_Works()
    {
        QuickSetupStubs.RespondOpenRouter(_llm);
        using var phone = PhoneWith(SecretOf(await SignInPhoneAsync(Client)));

        using var response = await SetupRoutes.QuickSetupAsync(phone, "openrouter", QuickSetupStubs.KEY, null, "/api/app");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = (await response.Content.ReadFromJsonAsync<JsonNode>())!;
        body["cleanup"]!["modelId"]!.GetValue<string>().ShouldBe("google/gemini-2.5-flash-lite");
        // The phone still reads Settings > AI as a read-only view, now with the models the setup saved.
        var view = (await phone.GetFromJsonAsync<JsonNode>("/api/settings/ai"))!;
        view["isAdmin"]!.GetValue<bool>().ShouldBeFalse();
        view["notSetUp"]!.GetValue<bool>().ShouldBeFalse();
    }
}
