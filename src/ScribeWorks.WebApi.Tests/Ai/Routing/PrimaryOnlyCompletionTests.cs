using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Summaries.Settings;

namespace ScribeWorks.WebApi.Tests.Ai.Routing;

[TestFixture]
public class PrimaryOnlyCompletionTests : AiApiFixture
{
    private const string BASE_URL = "https://llm.example.test/v1";

    [Test]
    public async Task Complete_ShouldRecordTheCallWithItsUsage()
    {
        Llm.Respond = _ => FakeLlmHandler.Json(
            System.Net.HttpStatusCode.OK,
            """{"choices":[{"message":{"role":"assistant","content":"the notes"}}],"usage":{"prompt_tokens":120,"completion_tokens":30}}""");
        var route = TestRoutes.To(new LlmEndpoint(BASE_URL, null, "model-a", 8192));
        var run = new LlmRun(Guid.NewGuid(), Guid.NewGuid(), LlmTask.Summary, LlmCallKind.Regenerate, Guid.NewGuid());

        var reply = await Factory.Services.GetRequiredService<IRoutedCompletion>()
            .CompleteAsync(route, run, [new LlmMessage(LlmRole.User, "hello")], CancellationToken.None);

        reply.Text.ShouldBe("the notes");
        reply.MadeBy.ShouldBe(route.Primary);
        reply.ByFallback.ShouldBeFalse();
        reply.Usage.ShouldBe(new LlmUsage(120, 30, null));
        var call = UsageSpy.Calls.ShouldHaveSingleItem();
        call.Run.ShouldBe(run);
        call.Model.ShouldBe(route.Primary);
        call.Usage.ShouldBe(reply.Usage);
        call.ByFallback.ShouldBeFalse();
        call.At.ShouldBe(Clock.GetUtcNow());
    }

    [Test]
    public async Task Complete_WhenTheCallFails_ShouldThrowAndRecordNothing()
    {
        Llm.Respond = _ => FakeLlmHandler.Json(System.Net.HttpStatusCode.Unauthorized, "{}");
        var route = TestRoutes.To(new LlmEndpoint(BASE_URL, null, "model-a", 8192));

        var failure = await Should.ThrowAsync<LlmFailureException>(() => Factory.Services.GetRequiredService<IRoutedCompletion>()
            .CompleteAsync(route, TestRoutes.Run(), [new LlmMessage(LlmRole.User, "hello")], CancellationToken.None));

        failure.Failure.ProviderId.ShouldBe(route.Primary.Ref.ProviderId);
        UsageSpy.Calls.ShouldBeEmpty();
    }
}
