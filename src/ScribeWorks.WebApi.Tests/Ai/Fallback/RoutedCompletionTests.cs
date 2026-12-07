using System.Net;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Summaries.Settings;

namespace ScribeWorks.WebApi.Tests.Ai.Fallback;

[TestFixture]
public class RoutedCompletionTests : AiApiFixture
{
    private const string PRIMARY_URL = "https://primary.example.test/v1";
    private const string FALLBACK_URL = "https://fallback.example.test/v1";
    private const string PRIMARY_HOST = "primary.example.test";
    private const string FALLBACK_HOST = "fallback.example.test";
    private const string ANSWER = """{"choices":[{"message":{"role":"assistant","content":"the notes"}}],"usage":{"prompt_tokens":10,"completion_tokens":5}}""";

    private static readonly IReadOnlyList<LlmMessage> Messages = [new LlmMessage(LlmRole.User, "hello")];

    private IRoutedCompletion Completion => Factory.Services.GetRequiredService<IRoutedCompletion>();

    // Each host answers with its own status; 200 is a chat answer.
    private Dictionary<string, HttpStatusCode> Hosts { get; } = new() { [PRIMARY_HOST] = HttpStatusCode.OK, [FALLBACK_HOST] = HttpStatusCode.OK };

    [SetUp]
    public void AnswerByHost()
    {
        Hosts[PRIMARY_HOST] = HttpStatusCode.OK;
        Hosts[FALLBACK_HOST] = HttpStatusCode.OK;
        Llm.Respond = request => Hosts[HostOf(request)] == HttpStatusCode.OK
            ? FakeLlmHandler.Json(HttpStatusCode.OK, ANSWER)
            : FakeLlmHandler.Json(Hosts[HostOf(request)], "{}");
    }

    [Test]
    public async Task Complete_WhenPrimaryUnreachable_ShouldUseFallbackAndMarkIt()
    {
        var route = await RouteAsync(ModelWhere.Cloud, ModelWhere.Cloud);
        Llm.Respond = request => HostOf(request) == PRIMARY_HOST
            ? throw new HttpRequestException("connection refused")
            : FakeLlmHandler.Json(HttpStatusCode.OK, ANSWER);

        var reply = await Completion.CompleteAsync(route, TestRoutes.Run(), Messages, CancellationToken.None);

        reply.ByFallback.ShouldBeTrue();
        reply.MadeBy.ShouldBe(route.Fallback);
        reply.Text.ShouldBe("the notes");
        UsageSpy.Calls.ShouldHaveSingleItem().ByFallback.ShouldBeTrue();
    }

    [TestCase(HttpStatusCode.Unauthorized)]
    [TestCase(HttpStatusCode.PaymentRequired)]
    [TestCase(HttpStatusCode.NotFound)]
    public async Task Complete_WhenPrimaryRefusesAtTheProvider_ShouldUseFallback(HttpStatusCode status)
    {
        var route = await RouteAsync(ModelWhere.Cloud, ModelWhere.Cloud);
        Hosts[PRIMARY_HOST] = status;

        var reply = await Completion.CompleteAsync(route, TestRoutes.Run(), Messages, CancellationToken.None);

        reply.ByFallback.ShouldBeTrue();
    }

    [Test]
    public async Task Complete_WhenLocalPrimaryAndCloudFallback_ShouldNeverCallTheCloud()
    {
        var route = await RouteAsync(ModelWhere.Local, ModelWhere.Cloud);
        Hosts[PRIMARY_HOST] = HttpStatusCode.PaymentRequired;

        var failure = await Should.ThrowAsync<LlmFailureException>(() => Completion.CompleteAsync(route, TestRoutes.Run(), Messages, CancellationToken.None));

        failure.Failure.Kind.ShouldBe(LlmFailureKind.NoCredit);
        failure.Failure.ProviderId.ShouldBe(route.Primary.Ref.ProviderId);
        Llm.Requests.Count.ShouldBe(1);
        UsageSpy.Calls.ShouldBeEmpty();
    }

    [Test]
    public async Task Complete_WhenCloudPrimaryAndLocalFallback_ShouldUseTheLocalFallback()
    {
        var route = await RouteAsync(ModelWhere.Cloud, ModelWhere.Local);
        Hosts[PRIMARY_HOST] = HttpStatusCode.Unauthorized;

        var reply = await Completion.CompleteAsync(route, TestRoutes.Run(), Messages, CancellationToken.None);

        reply.ByFallback.ShouldBeTrue();
    }

    [Test]
    public async Task Complete_AfterFallbackInARun_ShouldStayOnIt()
    {
        var route = await RouteAsync(ModelWhere.Cloud, ModelWhere.Cloud);
        var run = TestRoutes.Run();
        Hosts[PRIMARY_HOST] = HttpStatusCode.Unauthorized;
        await Completion.CompleteAsync(route, run, Messages, CancellationToken.None);
        Hosts[PRIMARY_HOST] = HttpStatusCode.OK;
        Llm.ClearRequests();

        var second = await Completion.CompleteAsync(route, run, Messages, CancellationToken.None);
        var otherRun = await Completion.CompleteAsync(route, TestRoutes.Run(), Messages, CancellationToken.None);

        second.ByFallback.ShouldBeTrue();
        otherRun.ByFallback.ShouldBeFalse();
        Llm.Requests.Count.ShouldBe(2);
    }

    [Test]
    public async Task Complete_WhenTimedOut_ShouldThrowWithoutFallback()
    {
        var route = await RouteAsync(ModelWhere.Cloud, ModelWhere.Cloud);
        Llm.RespondAsync = async (request, token) =>
        {
            Clock.Advance(TimeSpan.FromHours(1));
            await Task.Delay(Timeout.InfiniteTimeSpan, token);
            return FakeLlmHandler.Json(HttpStatusCode.OK, ANSWER);
        };

        var failure = await Should.ThrowAsync<LlmFailureException>(() => Completion.CompleteAsync(route, TestRoutes.Run(), Messages, CancellationToken.None));

        failure.Failure.Kind.ShouldBe(LlmFailureKind.TimedOut);
        // Only chat calls count: the hour the clock moves on also wakes the catalogue poller, whose model-list GETs reach this fake.
        Llm.Requests.Count(r => r.StartsWith("POST", StringComparison.Ordinal)).ShouldBe(1);
        UsageSpy.Calls.ShouldBeEmpty();
    }

    [Test]
    public async Task Complete_WhenFallbackFailsToo_ShouldThrowTheFallbacksFailure()
    {
        var route = await RouteAsync(ModelWhere.Cloud, ModelWhere.Cloud);
        Hosts[PRIMARY_HOST] = HttpStatusCode.Unauthorized;
        Hosts[FALLBACK_HOST] = HttpStatusCode.PaymentRequired;

        var failure = await Should.ThrowAsync<LlmFailureException>(() => Completion.CompleteAsync(route, TestRoutes.Run(), Messages, CancellationToken.None));

        failure.Failure.Kind.ShouldBe(LlmFailureKind.NoCredit);
        failure.Failure.ProviderId.ShouldBe(route.Fallback!.Ref.ProviderId);
    }

    [Test]
    public async Task Complete_ShouldLogBothCalls()
    {
        var route = await RouteAsync(ModelWhere.Cloud, ModelWhere.Cloud);
        var run = TestRoutes.Run();
        await Completion.CompleteAsync(route, run, Messages, CancellationToken.None);
        var fellBack = TestRoutes.Run();
        Hosts[PRIMARY_HOST] = HttpStatusCode.Unauthorized;
        await Completion.CompleteAsync(route, fellBack, Messages, CancellationToken.None);

        UsageSpy.Calls.Count.ShouldBe(2);
        UsageSpy.Calls[0].Run.ShouldBe(run);
        UsageSpy.Calls[0].Model.ShouldBe(route.Primary);
        UsageSpy.Calls[0].ByFallback.ShouldBeFalse();
        UsageSpy.Calls[0].Usage.ShouldBe(new LlmUsage(10, 5, null));
        UsageSpy.Calls[1].Run.ShouldBe(fellBack);
        UsageSpy.Calls[1].Model.ShouldBe(route.Fallback);
        UsageSpy.Calls[1].ByFallback.ShouldBeTrue();
    }

    [Test]
    public async Task Complete_ShouldReportHealth()
    {
        var route = await RouteAsync(ModelWhere.Cloud, ModelWhere.Cloud);
        var primary = route.Primary.Ref.ProviderId;
        var fallback = route.Fallback!.Ref.ProviderId;

        await Completion.CompleteAsync(route, TestRoutes.Run(), Messages, CancellationToken.None);
        (await Ai.ReadProviderAsync(primary))!.Status.ShouldBe(ProviderStatus.Working);

        Hosts[PRIMARY_HOST] = HttpStatusCode.Unauthorized;
        await Completion.CompleteAsync(route, TestRoutes.Run(), Messages, CancellationToken.None);
        (await Ai.ReadProviderAsync(primary))!.Status.ShouldBe(ProviderStatus.KeyRefused);
        (await Ai.ReadProviderAsync(fallback))!.Status.ShouldBe(ProviderStatus.Working);

        Hosts[PRIMARY_HOST] = HttpStatusCode.PaymentRequired;
        await Completion.CompleteAsync(route, TestRoutes.Run(), Messages, CancellationToken.None);
        (await Ai.ReadProviderAsync(primary))!.Status.ShouldBe(ProviderStatus.NoCredit);

        Llm.Respond = request => HostOf(request) == PRIMARY_HOST
            ? throw new HttpRequestException("connection refused")
            : FakeLlmHandler.Json(HttpStatusCode.OK, ANSWER);
        await Completion.CompleteAsync(route, TestRoutes.Run(), Messages, CancellationToken.None);
        (await Ai.ReadProviderAsync(primary))!.Status.ShouldBe(ProviderStatus.Unreachable);
    }

    private static string HostOf(HttpRequestMessage request) => request.RequestUri!.Host;

    // Two providers that exist in the database, so health has a row to write.
    private async Task<TaskRoute> RouteAsync(ModelWhere primary, ModelWhere fallback)
    {
        var first = await Ai.ProviderAsync();
        var second = await Ai.ProviderAsync();
        return new TaskRoute(
            LlmTask.Summary,
            TestRoutes.Model(new LlmEndpoint(PRIMARY_URL, null, "model-a", 8192), primary, first.Id),
            TestRoutes.Model(new LlmEndpoint(FALLBACK_URL, null, "model-b", 8192), fallback, second.Id));
    }
}
