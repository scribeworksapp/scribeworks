using System.Net;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Tests.Summaries.Settings;

namespace ScribeWorks.WebApi.Tests.Summaries.Llm;

[TestFixture]
public class OpenAiCompatibleClientTests
{
    private static readonly Guid ProviderId = Guid.Parse("8a1c0c52-7f43-4f0c-9d0e-2a5b6a0a1111");

    private static LlmEndpoint Endpoint(Guid? providerId = null) => new(LlmClientRig.PLAIN_URL, null, "model", 8192, ProviderId: providerId);

    [Test]
    public async Task CompleteAsync_ShouldReturnUsageFromTheReply()
    {
        var rig = new LlmClientRig();
        rig.Answer(HttpStatusCode.OK, """{"choices":[{"message":{"content":"hello"}}],"usage":{"prompt_tokens":120,"completion_tokens":30,"cost":0.0042}}""");

        var reply = await rig.Client.CompleteAsync(Endpoint(), LlmClientRig.Hello, CancellationToken.None);

        reply.Text.ShouldBe("hello");
        reply.Usage.ShouldBe(new LlmUsage(120, 30, 0.0042m));
    }

    [Test]
    public async Task CompleteAsync_WhenNoUsage_ShouldReturnZeroTokensAndNullCost()
    {
        var rig = new LlmClientRig();
        rig.Answer(HttpStatusCode.OK, FakeLlmHandler.CHAT_OK);

        var reply = await rig.Client.CompleteAsync(Endpoint(), LlmClientRig.Hello, CancellationToken.None);

        reply.Usage.ShouldBe(new LlmUsage(0, 0, null));
    }

    [Test]
    public async Task CompleteAsync_When402_ShouldFailWithNoCredit()
    {
        var rig = new LlmClientRig();
        rig.Answer(HttpStatusCode.PaymentRequired, "{}");

        var failure = await Should.ThrowAsync<LlmFailureException>(() => rig.Client.CompleteAsync(Endpoint(), LlmClientRig.Hello, CancellationToken.None));

        failure.Failure.Kind.ShouldBe(LlmFailureKind.NoCredit);
    }

    [Test]
    public async Task CompleteAsync_Failure_ShouldCarryTheProviderId()
    {
        var rig = new LlmClientRig();
        rig.Answer(HttpStatusCode.Unauthorized, "{}");

        var failure = await Should.ThrowAsync<LlmFailureException>(() => rig.Client.CompleteAsync(Endpoint(ProviderId), LlmClientRig.Hello, CancellationToken.None));

        failure.Failure.ProviderId.ShouldBe(ProviderId);
    }

    [Test]
    public async Task CompleteAsync_WhenTheRequestIsTooLong_ShouldSendPeopleToSettingsAi()
    {
        var rig = new LlmClientRig();
        rig.Answer(HttpStatusCode.BadRequest, """{"error":{"message":"This model's maximum context length is 8192 tokens."}}""");

        var failure = await Should.ThrowAsync<LlmFailureException>(() => rig.Client.CompleteAsync(Endpoint(), LlmClientRig.Hello, CancellationToken.None));

        failure.Failure.Kind.ShouldBe(LlmFailureKind.ContextTooLong);
        failure.Failure.Message.ShouldBe("model can't take a request this long. Lower the context window in Settings › AI.");
    }
}
