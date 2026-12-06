using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;

namespace ScribeWorks.WebApi.Tests.Summaries.Settings;

// The request timeout is applied per request from the setting, on the fake clock: a model that never answers is given up
// on exactly when the limit passes, and the failure names that limit.
[TestFixture]
public class SummarySettingsTimeoutTests : SummarySettingsFixture
{
    [TestCase(90, "90 seconds")]
    [TestCase(300, "5 minutes")]
    [TestCase(60, "1 minute")]
    public async Task TestConnection_WhenModelNeverAnswers_ShouldTimeOutWithTheConfiguredLimit(int seconds, string said)
    {
        var chatToken = new TaskCompletionSource<CancellationToken>();
        Llm.RespondAsync = async (request, token) =>
        {
            if (request.Method == HttpMethod.Get)
            {
                return FakeLlmHandler.Json(HttpStatusCode.OK, FakeLlmHandler.Models("llama3.1:8b"));
            }
            chatToken.SetResult(token);
            await Task.Delay(Timeout.Infinite, token);
            return FakeLlmHandler.Json(HttpStatusCode.OK, FakeLlmHandler.CHAT_OK);
        };

        var pending = Client.PostAsJsonAsync($"{SETTINGS}/test", TestRequest(timeoutSeconds: seconds));
        var token = await chatToken.Task;
        Clock.Advance(TimeSpan.FromSeconds(seconds - 1));
        var cancelledEarly = token.IsCancellationRequested;
        Clock.Advance(TimeSpan.FromSeconds(1));
        var result = (await (await pending).Content.ReadFromJsonAsync<JsonNode>())!;

        cancelledEarly.ShouldBeFalse();
        result["ok"]!.GetValue<bool>().ShouldBeFalse();
        result["message"]!.GetValue<string>().ShouldBe("Couldn't connect: the server took too long");
        result["detail"]!.GetValue<string>().ShouldBe($"localhost didn't answer within {said}.");
    }

    [Test]
    public async Task TestConnection_WhenNoTimeoutInForm_ShouldUseTheSavedOne()
    {
        await Client.PutAsJsonAsync(SETTINGS, AdminRequest(timeoutSeconds: 45));
        var chatToken = new TaskCompletionSource<CancellationToken>();
        Llm.RespondAsync = async (request, token) =>
        {
            if (request.Method == HttpMethod.Get)
            {
                return FakeLlmHandler.Json(HttpStatusCode.OK, FakeLlmHandler.Models("llama3.1:8b"));
            }
            chatToken.SetResult(token);
            await Task.Delay(Timeout.Infinite, token);
            return FakeLlmHandler.Json(HttpStatusCode.OK, FakeLlmHandler.CHAT_OK);
        };

        var pending = Client.PostAsJsonAsync($"{SETTINGS}/test", TestRequest());
        await chatToken.Task;
        Clock.Advance(TimeSpan.FromSeconds(45));
        var result = (await (await pending).Content.ReadFromJsonAsync<JsonNode>())!;
        await Client.PutAsJsonAsync(SETTINGS, AdminRequest());

        result["detail"]!.GetValue<string>().ShouldBe("localhost didn't answer within 45 seconds.");
    }
}
