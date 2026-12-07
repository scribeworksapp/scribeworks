using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;

namespace ScribeWorks.WebApi.Tests.Summaries.Settings;

[TestFixture]
public class SummarySettingsTests : SummarySettingsFixture
{
    private const string SECRET = "sk-or-v1-supersecret-3f9a";

    [Test]
    public async Task GetSettings_WhenAdmin_ShouldShowEndpointWithoutKey()
    {
        await Client.PutAsJsonAsync(SETTINGS, AdminRequest(SECRET));

        var text = await (await Client.GetAsync(SETTINGS)).Content.ReadAsStringAsync();
        var body = JsonNode.Parse(text)!;

        body["isAdmin"]!.GetValue<bool>().ShouldBeTrue();
        var endpoint = body["admin"]!["endpoint"]!;
        endpoint["baseUrl"]!.GetValue<string>().ShouldBe("https://openrouter.ai/api/v1");
        endpoint["model"]!.GetValue<string>().ShouldBe("llama3.1:8b");
        endpoint["hasKey"]!.GetValue<bool>().ShouldBeTrue();
        endpoint["keyHint"]!.GetValue<string>().ShouldBe("3f9a");
        endpoint["lockedBy"]!["baseUrl"].ShouldBeNull();
        text.ShouldNotContain("supersecret");
    }

    [Test]
    public async Task PutSettings_WhenTimeoutSet_ShouldShowItAndKeepItOnGet()
    {
        var saved = await Client.PutAsJsonAsync(SETTINGS, AdminRequest(timeoutSeconds: 300));
        var afterPut = (await saved.Content.ReadFromJsonAsync<JsonNode>())!["admin"]!["endpoint"]!;
        var afterGet = (await Client.GetFromJsonAsync<JsonNode>(SETTINGS))!["admin"]!["endpoint"]!;
        await Client.PutAsJsonAsync(SETTINGS, AdminRequest());
        var afterClear = (await Client.GetFromJsonAsync<JsonNode>(SETTINGS))!["admin"]!["endpoint"]!;

        afterPut["requestTimeoutSeconds"]!.GetValue<int>().ShouldBe(300);
        afterGet["requestTimeoutSeconds"]!.GetValue<int>().ShouldBe(300);
        afterGet["lockedBy"]!["requestTimeoutSeconds"].ShouldBeNull();
        afterClear["requestTimeoutSeconds"]!.GetValue<int>().ShouldBe(120);
    }

    [TestCase(9)]
    [TestCase(3601)]
    [TestCase(0)]
    public async Task PutSettings_WhenTimeoutOutOfRange_Should400NamingTheField(int seconds)
    {
        var response = await Client.PutAsJsonAsync(SETTINGS, AdminRequest(timeoutSeconds: seconds));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["field"]!.GetValue<string>().ShouldBe("requestTimeoutSeconds");
    }

    [TestCase(10)]
    [TestCase(3600)]
    public async Task PutSettings_WhenTimeoutAtTheEdgeOfTheRange_ShouldSaveIt(int seconds)
    {
        var response = await Client.PutAsJsonAsync(SETTINGS, AdminRequest(timeoutSeconds: seconds));
        var endpoint = (await response.Content.ReadFromJsonAsync<JsonNode>())!["admin"]!["endpoint"]!;
        await Client.PutAsJsonAsync(SETTINGS, AdminRequest());

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        endpoint["requestTimeoutSeconds"]!.GetValue<int>().ShouldBe(seconds);
    }

    [Test]
    public async Task TestConnection_WhenTimeoutOutOfRange_Should400()
    {
        var response = await Client.PostAsJsonAsync($"{SETTINGS}/test", TestRequest(timeoutSeconds: 5));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["field"]!.GetValue<string>().ShouldBe("requestTimeoutSeconds");
    }

    [Test]
    public async Task GetSettings_WhenMember_ShouldShowHostModelAndAdminOnly()
    {
        await Client.PutAsJsonAsync(SETTINGS, AdminRequest(SECRET));
        using var member = ClientFor(await TestUsers.ApprovedAsync("settings-member@example.test"));

        var text = await (await member.GetAsync(SETTINGS)).Content.ReadAsStringAsync();
        var body = JsonNode.Parse(text)!;

        body["isAdmin"]!.GetValue<bool>().ShouldBeFalse();
        body["admin"].ShouldBeNull();
        var privacy = body["privacy"]!;
        privacy["isSetUp"]!.GetValue<bool>().ShouldBeTrue();
        privacy["host"]!.GetValue<string>().ShouldBe("openrouter.ai");
        privacy["model"]!.GetValue<string>().ShouldBe("llama3.1:8b");
        privacy["adminName"]!.GetValue<string>().ShouldBe("admin");
        text.ShouldNotContain("supersecret");
        text.ShouldNotContain("3f9a");
    }

    [Test]
    public async Task PutSettings_WhenKeyEmpty_ShouldKeepStoredKey()
    {
        await Client.PutAsJsonAsync(SETTINGS, AdminRequest(SECRET));

        await Client.PutAsJsonAsync(SETTINGS, AdminRequest(null));
        var afterEmpty = await Client.PutAsJsonAsync(SETTINGS, AdminRequest(string.Empty));
        var endpoint = (await afterEmpty.Content.ReadFromJsonAsync<JsonNode>())!["admin"]!["endpoint"]!;
        Llm.ClearRequests();
        await Client.PostAsJsonAsync($"{SETTINGS}/test", TestRequest(null, baseUrl: "https://openrouter.ai/api/v1"));

        endpoint["hasKey"]!.GetValue<bool>().ShouldBeTrue();
        endpoint["keyHint"]!.GetValue<string>().ShouldBe("3f9a");
        Llm.Requests.ShouldAllBe(r => r.EndsWith($"Bearer {SECRET}"));
        Llm.Requests.Count.ShouldBe(2);
    }

    [Test]
    public async Task PutSettings_WhenClearApiKey_ShouldRemoveStoredKey()
    {
        await Client.PutAsJsonAsync(SETTINGS, AdminRequest(SECRET));
        var body = System.Text.Json.JsonSerializer.SerializeToNode(AdminRequest(null))!.AsObject();
        body["clearApiKey"] = true;

        var response = await Client.PutAsJsonAsync(SETTINGS, body);
        var endpoint = (await response.Content.ReadFromJsonAsync<JsonNode>())!["admin"]!["endpoint"]!;
        Llm.ClearRequests();
        await Client.PostAsJsonAsync($"{SETTINGS}/test", TestRequest(null, baseUrl: "https://openrouter.ai/api/v1"));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        endpoint["hasKey"]!.GetValue<bool>().ShouldBeFalse();
        endpoint["keyHint"].ShouldBeNull();
        Llm.Requests.ShouldNotBeEmpty();
        Llm.Requests.ShouldAllBe(r => !r.Contains(SECRET));
    }

    [Test]
    public async Task PutSettings_WhenNewKeyAndClearApiKey_ShouldStoreTheNewKey()
    {
        await Client.PutAsJsonAsync(SETTINGS, AdminRequest(SECRET));
        var body = System.Text.Json.JsonSerializer.SerializeToNode(AdminRequest("sk-or-v1-replacement-7k2m"))!.AsObject();
        body["clearApiKey"] = true;

        var response = await Client.PutAsJsonAsync(SETTINGS, body);
        var endpoint = (await response.Content.ReadFromJsonAsync<JsonNode>())!["admin"]!["endpoint"]!;

        endpoint["hasKey"]!.GetValue<bool>().ShouldBeTrue();
        endpoint["keyHint"]!.GetValue<string>().ShouldBe("7k2m");
    }

    [Test]
    public async Task PutSettings_WhenKeySaved_ShouldNotStoreItAsPlainText()
    {
        await Client.PutAsJsonAsync(SETTINGS, AdminRequest(SECRET));

        foreach (var suffix in new[] { "", "-wal" })
        {
            var path = DbPath + suffix;
            if (!File.Exists(path))
            {
                continue;
            }
            using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            using var buffer = new MemoryStream();
            await stream.CopyToAsync(buffer);
            System.Text.Encoding.Latin1.GetString(buffer.ToArray()).ShouldNotContain("supersecret");
        }
    }

    [Test]
    public async Task PutSettings_WhenMember_Should403()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("put-member@example.test"));

        var response = await member.PutAsJsonAsync(SETTINGS, AdminRequest());

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task PutSettings_WhenBaseUrlNotAUrl_Should400NamingTheField()
    {
        var response = await Client.PutAsJsonAsync(SETTINGS, AdminRequest(baseUrl: "openrouter"));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["field"]!.GetValue<string>().ShouldBe("baseUrl");
    }

    [Test]
    public async Task PutSettings_WhenNewPeopleFixed_ShouldShowItToAdmin()
    {
        var request = new
        {
            baseUrl = "https://openrouter.ai/api/v1",
            apiKey = (string?)null,
            model = "llama3.1:8b",
            contextTokens = 8192,
            autoSummarise = false,
            newPeopleMode = "fixed",
            newPeopleTemplateId = MeetingId,
        };

        var response = await Client.PutAsJsonAsync(SETTINGS, request);
        var defaults = (await response.Content.ReadFromJsonAsync<JsonNode>())!["admin"]!["defaults"]!;

        defaults["autoSummarise"]!.GetValue<bool>().ShouldBeFalse();
        defaults["newPeopleMode"]!.GetValue<string>().ShouldBe("fixed");
        defaults["newPeopleTemplateName"]!.GetValue<string>().ShouldBe("Meeting");
        await Client.PutAsJsonAsync(SETTINGS, AdminRequest());
    }

    [Test]
    public async Task PutMine_WhenTemplateNotUsable_Should400()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("mine-bad@example.test"));

        var response = await member.PutAsJsonAsync($"{SETTINGS}/mine", new { mode = "fixed", templateId = Guid.NewGuid() });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["field"]!.GetValue<string>().ShouldBe("templateId");
    }

    [Test]
    public async Task PutMine_WhenFixedTemplateUsable_ShouldShowItAsTheDefault()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("mine-ok@example.test"));

        var response = await member.PutAsJsonAsync($"{SETTINGS}/mine", new { mode = "fixed", templateId = MeetingId });
        var mine = (await response.Content.ReadFromJsonAsync<JsonNode>())!["yourDefault"]!;

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        mine["mode"]!.GetValue<string>().ShouldBe("fixed");
        mine["templateName"]!.GetValue<string>().ShouldBe("Meeting");
        mine["templates"]!.AsArray().Count.ShouldBe(6);
        mine["templates"]![0]!["kind"]!.GetValue<string>().ShouldBe("builtIn");
    }

    [Test]
    public async Task PutMine_WhenBackToDetect_ShouldClearTheTemplate()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("mine-detect@example.test"));
        await member.PutAsJsonAsync($"{SETTINGS}/mine", new { mode = "fixed", templateId = MeetingId });

        var response = await member.PutAsJsonAsync($"{SETTINGS}/mine", new { mode = "detect", templateId = MeetingId });
        var mine = (await response.Content.ReadFromJsonAsync<JsonNode>())!["yourDefault"]!;

        mine["mode"]!.GetValue<string>().ShouldBe("detect");
        mine["templateId"].ShouldBeNull();
    }

    [Test]
    public async Task TestConnection_When401_ShouldSayKeyTurnedDown()
    {
        Llm.Respond = _ => FakeLlmHandler.Json(HttpStatusCode.Unauthorized, """{"error":"nope"}""");

        var result = await TestAsync(TestRequest("bad", baseUrl: "https://openrouter.ai/api/v1"));

        result["ok"]!.GetValue<bool>().ShouldBeFalse();
        result["message"]!.GetValue<string>().ShouldContain("API key");
        result["detail"]!.GetValue<string>().ShouldBe("openrouter.ai turned down the API key. Check it, or replace it with a new one.");
    }

    [Test]
    public async Task TestConnection_WhenModelMissing_ShouldListModels()
    {
        var result = await TestAsync(TestRequest(model: "gemma2:9b"));

        result["ok"]!.GetValue<bool>().ShouldBeFalse();
        result["message"]!.GetValue<string>().ShouldBe("The server has no model called gemma2:9b");
        result["detail"]!.GetValue<string>().ShouldContain("qwen2.5:7b");
        result["models"]!.AsArray().Select(m => m!.GetValue<string>()).ShouldBe(["llama3.1:8b", "qwen2.5:7b"]);
    }

    [Test]
    public async Task TestConnection_WhenOk_ShouldReportSecondsAndParts()
    {
        var result = await TestAsync(TestRequest());

        result["ok"]!.GetValue<bool>().ShouldBeTrue();
        result["message"]!.GetValue<string>().ShouldStartWith("The model answered in ");
        result["seconds"]!.GetValue<double>().ShouldBeGreaterThanOrEqualTo(0);
        result["partsEstimate"]!.GetValue<string>().ShouldBe("about 4 parts");
        result["detail"]!.GetValue<string>().ShouldContain("8,192 tokens");
        Llm.Requests.ShouldContain(r => r.StartsWith("GET /v1/models"));
        Llm.Requests.ShouldContain(r => r.StartsWith("POST /v1/chat/completions"));
    }

    [Test]
    public async Task TestConnection_WhenUnreachable_ShouldSayItDidntAnswer()
    {
        Llm.Respond = _ => throw new HttpRequestException("connection refused");

        var result = await TestAsync(TestRequest());

        result["ok"]!.GetValue<bool>().ShouldBeFalse();
        result["detail"]!.GetValue<string>().ShouldBe("localhost didn't answer. Check the base URL and that the server is running.");
    }

    [Test]
    public async Task TestConnection_WhenBaseUrlNotAUrl_Should400NamingTheField()
    {
        var response = await Client.PostAsJsonAsync($"{SETTINGS}/test", TestRequest(baseUrl: "localhost:11434"));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["field"]!.GetValue<string>().ShouldBe("baseUrl");
    }

    private async Task<JsonNode> TestAsync(object request)
    {
        var response = await Client.PostAsJsonAsync($"{SETTINGS}/test", request);
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return (await response.Content.ReadFromJsonAsync<JsonNode>())!;
    }
}
