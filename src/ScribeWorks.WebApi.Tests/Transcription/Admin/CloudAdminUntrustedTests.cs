using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Transcription.Admin.Cloud;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Tests.Summaries.Settings;
using ScribeWorks.WebApi.Tests.Transcription.Fakes;

namespace ScribeWorks.WebApi.Tests.Transcription.Admin;

// What a provider says is not trusted. Each bad answer is a 400 with words for the admin, or a shorter list; never a 500, and the
// message never carries the key or the provider's own text.
[TestFixture]
public class CloudAdminUntrustedTests : CloudAdminFixture
{
    [TestCase("<html>Bad gateway</html>", "didn't answer with JSON")]
    [TestCase("", "didn't answer with JSON")]
    [TestCase("[1,2,3]", "didn't give a list of models")]
    [TestCase("null", "didn't give a list of models")]
    [TestCase("\"models\"", "didn't give a list of models")]
    [TestCase("42", "didn't give a list of models")]
    [TestCase("{}", "didn't give a list of models")]
    [TestCase("""{"data":{"id":"whisper-1"}}""", "didn't give a list of models")]
    [TestCase("""{"data":"whisper-1"}""", "didn't give a list of models")]
    public async Task Available_WhenTheAnswerIsNotAListOfModels_ShouldAnswer400WithWordsForTheAdmin(string body, string words)
    {
        var provider = await OpenRouterAsync();
        ListIs(body);

        var response = await AvailableAsync(provider.Id);

        (await Clear400Async(response, words)).ShouldNotContain(KEY);
    }

    [TestCase(HttpStatusCode.Unauthorized, "refused the key")]
    [TestCase(HttpStatusCode.Forbidden, "refused the key")]
    [TestCase(HttpStatusCode.InternalServerError, "answered 500")]
    [TestCase(HttpStatusCode.NotFound, "answered 404")]
    [TestCase(HttpStatusCode.TooManyRequests, "answered 429")]
    public async Task Available_WhenTheProviderAnswersAnErrorStatus_ShouldAnswer400AndNotRepeatItsWords(HttpStatusCode status, string words)
    {
        var provider = await CustomAsync();
        Llm.Respond = _ => FakeLlmHandler.Json(status, $$"""{"error":"secret detail {{KEY}}"}""");

        var response = await AvailableAsync(provider.Id);

        (await Clear400Async(response, words)).ShouldNotContain(KEY);
        (await response.Content.ReadAsStringAsync()).ShouldNotContain("secret detail");
    }

    [Test]
    public async Task Available_WhenTheProviderTimesOut_ShouldAnswer400()
    {
        var provider = await CustomAsync();
        Llm.RespondAsync = (_, _) => throw new TaskCanceledException("The request timed out.", new TimeoutException());

        var response = await AvailableAsync(provider.Id);

        (await Clear400Async(response, "didn't answer in time")).ShouldNotContain(KEY);
    }

    [Test]
    public async Task Available_WhenTheProviderNeverAnswersWithinTheLimit_ShouldAnswer400()
    {
        var provider = await CustomAsync();
        var asked = new TaskCompletionSource();
        Llm.RespondAsync = async (_, token) =>
        {
            asked.SetResult();
            await Task.Delay(Timeout.Infinite, token);
            return FakeLlmHandler.Json(HttpStatusCode.OK, "{}");
        };

        var waiting = AvailableAsync(provider.Id);
        await Within.SecondsAsync(asked.Task);
        Clock.Advance(TimeSpan.FromSeconds(31));
        var response = await Within.SecondsAsync(waiting);

        (await Clear400Async(response, "didn't answer in time")).ShouldNotContain(KEY);
    }

    [Test]
    public async Task Available_WhenTheProviderCannotBeReached_ShouldAnswer400()
    {
        var provider = await CustomAsync();
        Llm.RespondAsync = (_, _) => throw new HttpRequestException("connection refused");

        var response = await AvailableAsync(provider.Id);

        (await Clear400Async(response, "could not be reached")).ShouldNotContain(KEY);
    }

    [Test]
    public async Task Available_WhenTheAnswerIsFarTooBig_ShouldAnswer400()
    {
        var provider = await CustomAsync();
        Llm.Respond = _ => new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("""{"data":[{"id":"whisper-1","name":"%""" + new string('x', 5_000_000) + "\"}]}", Encoding.UTF8, "application/json") };

        var response = await AvailableAsync(provider.Id);

        (await Clear400Async(response, "could not be reached, or its list was too long")).ShouldNotContain(KEY);
    }

    [Test]
    public async Task Available_WhenTheListHasJunkInIt_ShouldKeepTheGoodEntriesOnce()
    {
        var provider = await OpenRouterAsync();
        var tooLong = new string('m', SpeechModelOffer.MODEL_ID_MAX + 1);
        ListIs($$$"""
            {"data":[
              "just a string", 7, null, [], {"name":"no id"}, {"id":42}, {"id":""}, {"id":"  "}, {"id":"{{{tooLong}}}"}, {"id":"bad\u0007id"},
              {"id":"good/one","name":"Good one","pricing":{"prompt":"0.00001","completion":"0"}},
              {"id":"good/one","name":"Same id again","pricing":{"prompt":"0.001"}},
              {"id":"good/two"}
            ]}
            """);

        var list = await ListOfAsync(await AvailableAsync(provider.Id));

        list.Select(m => m!["modelId"]!.GetValue<string>()).ShouldBe(["good/one", "good/two"]);
        list[0]!["label"]!.GetValue<string>().ShouldBe("Good one");
        list[0]!["priceLabel"]!.GetValue<string>().ShouldBe("$0.04 / hour");
        list[1]!["label"]!.GetValue<string>().ShouldBe("good/two");
    }

    [TestCase("""{"prompt":"free"}""")]
    [TestCase("""{"prompt":"-1"}""")]
    [TestCase("""{"prompt":"1e999"}""")]
    [TestCase("""{"prompt":99999999999999999999}""")]
    [TestCase("""{"prompt":{"nested":1}}""")]
    [TestCase("""{"prompt":null}""")]
    [TestCase("""{"prompt":[1]}""")]
    [TestCase("""{"other":"0.1"}""")]
    // Priced by the token, and priced by something longer than a second: both are in OpenRouter's real list.
    [TestCase("""{"prompt":"0.0000025","completion":"0.00001"}""")]
    [TestCase("""{"prompt":"0.36","completion":"0"}""")]
    [TestCase("{}")]
    [TestCase("\"cheap\"")]
    [TestCase("[]")]
    [TestCase("null")]
    public async Task Available_WhenAPriceIsMissingOrMakesNoSense_ShouldListTheModelWithNoPrice(string pricing)
    {
        var provider = await OpenRouterAsync();
        ListIs("""{"data":[{"id":"openai/whisper-1","pricing":""" + pricing + "}]}");

        var list = await ListOfAsync(await AvailableAsync(provider.Id));

        list.Count.ShouldBe(1);
        list[0]!["priceLabel"].ShouldBeNull();
    }

    [TestCase("0.0000305556", "$0.11 / hour")]
    [TestCase("0.0001", "$0.36 / hour")]
    [TestCase("0", "Free")]
    [TestCase("0.0000000001", "<$0.01 / hour")]
    public async Task Available_WhenAPriceIsGiven_ShouldShowItPerHour(string perSecond, string label)
    {
        var provider = await OpenRouterAsync();
        OpenRouterIs(("openai/whisper-1", "Whisper", perSecond));

        var list = await ListOfAsync(await AvailableAsync(provider.Id));

        list[0]!["priceLabel"]!.GetValue<string>().ShouldBe(label);
    }

    [Test]
    public async Task Available_WhenThePriceIsANumberNotAString_ShouldReadIt()
    {
        var provider = await OpenRouterAsync();
        ListIs("""{"data":[{"id":"openai/whisper-1","pricing":{"prompt":0.0001}}]}""");

        var list = await ListOfAsync(await AvailableAsync(provider.Id));

        list[0]!["priceLabel"]!.GetValue<string>().ShouldBe("$0.36 / hour");
    }

    [TestCase(HttpStatusCode.InternalServerError, "{}")]
    [TestCase(HttpStatusCode.OK, "<html>")]
    [TestCase(HttpStatusCode.OK, "[]")]
    public async Task Available_WhenOnlyThePricesCannotBeRead_ShouldListTheModelsWithNoPrice(HttpStatusCode status, string prices)
    {
        var provider = await OpenRouterAsync();
        Llm.Respond = request => request.RequestUri!.AbsolutePath == "/api/v1/models"
            ? FakeLlmHandler.Json(status, prices)
            : FakeLlmHandler.Json(HttpStatusCode.OK, FakeLlmHandler.Models("openai/whisper-1"));

        var list = await ListOfAsync(await AvailableAsync(provider.Id));

        list.ShouldHaveSingleItem()!["priceLabel"].ShouldBeNull();
    }

    [TestCase("""{"data":[{"id":"whisper-1","id":"whisper-2"}]}""")]
    [TestCase("""{"data":[],"data":[]}""")]
    public async Task Available_WhenAnAnswerNamesAThingTwice_ShouldAnswer400(string body)
    {
        var provider = await CustomAsync();
        ListIs(body);

        (await Clear400Async(await AvailableAsync(provider.Id), "didn't answer with JSON")).ShouldNotContain(KEY);
    }

    [Test]
    public async Task Available_WhenTheTextIsNotText_ShouldPassItOverAndReadTheRest()
    {
        var provider = await CustomAsync();
        var cutInAPair = new string('n', SpeechModelOffer.LABEL_MAX - 1) + "\U0001F3A4";
        Llm.Respond = _ =>
        {
            var answer = FakeLlmHandler.Json(HttpStatusCode.OK, $$"""{"data":[{"id":"whisper-\ud800"},{"id":"whisper-1","name":"a\u0000b"},{"id":"whisper-2","name":"{{cutInAPair}}"}]}""");
            answer.Content.Headers.ContentType!.CharSet = "no-such-charset";
            return answer;
        };

        var list = await ListOfAsync(await AvailableAsync(provider.Id));

        list.Select(m => m!["modelId"]!.GetValue<string>()).ShouldBe(["whisper-1", "whisper-2"]);
        list.Select(m => m!["label"]!.GetValue<string>()).ShouldBe(["whisper-1", new string('n', SpeechModelOffer.LABEL_MAX - 1)]);
    }

    [Test]
    public async Task Available_WhenTheListIsHuge_ShouldAnswerTheFirstFiveHundredInOrder()
    {
        var provider = await CustomAsync();
        ListIds([.. Enumerable.Range(0, 1200).Select(i => $"whisper-{i:D4}")]);

        var list = await ListOfAsync(await AvailableAsync(provider.Id));

        list.Count.ShouldBe(CloudSpeechModelLists.MAX_MODELS);
        list[0]!["modelId"]!.GetValue<string>().ShouldBe("whisper-0000");
    }

    [Test]
    public async Task Available_WhenTheNamesAreLongOrOdd_ShouldCutTheLabelToWhatARowKeeps()
    {
        var provider = await OpenRouterAsync();
        var longName = new string('n', 500);
        ListIs($$"""{"data":[{"id":"openai/whisper-1","name":"{{longName}}","endpoints":[{"provider_name":"{{new string('h', 100)}}"},{"provider_name":"Groq"},{"provider_name":"Groq"},{"x":1},7,{"provider_name":"A"},{"provider_name":"B"},{"provider_name":"C"}]}]}""");

        var list = await ListOfAsync(await AvailableAsync(provider.Id));

        list[0]!["label"]!.GetValue<string>().Length.ShouldBe(SpeechModelOffer.LABEL_MAX);
        list[0]!["detailLabel"]!.GetValue<string>().ShouldBe("99 languages · Groq, A, B");
        (await AddAsync(provider.Id, "openai/whisper-1")).EnsureSuccessStatusCode();
        (await OffersAsync()).Single().Label.Length.ShouldBe(SpeechModelOffer.LABEL_MAX);
    }

    [Test]
    public async Task Available_ShouldNeverReturnTheKey()
    {
        var provider = await OpenRouterAsync();
        OpenRouterIs(("openai/whisper-1", "Whisper", "0.0001"));

        var available = await AvailableAsync(provider.Id);
        var added = await AddAsync(provider.Id, "openai/whisper-1");

        (await available.Content.ReadAsStringAsync()).ShouldNotContain(KEY);
        (await added.Content.ReadAsStringAsync()).ShouldNotContain(KEY);
        (await Client.GetStringAsync(ROUTE)).ShouldNotContain(KEY);
    }

    private static async Task<string> Clear400Async(HttpResponseMessage response, string words)
    {
        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var body = await response.Content.ReadAsStringAsync();
        body.ShouldContain(words);
        JsonNode.Parse(body)!["error"]!.GetValue<string>().ShouldNotBeNullOrWhiteSpace();
        return body;
    }
}
