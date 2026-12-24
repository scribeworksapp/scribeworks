using System.Buffers.Binary;
using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Transcription;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Features.Transcription.Engine;
using ScribeWorks.WebApi.Features.Transcription.Models;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Identity.PhonePath;
using ScribeWorks.WebApi.Tests.Transcription.Fakes;

namespace ScribeWorks.WebApi.Tests.Transcription.Cloud;

// The real cloud half, with the "speech" socket stubbed. The key is checked everywhere it could leak: the request carries it as a
// bearer token, and nothing the session throws or logs may.
[TestFixture]
public class CloudSpeechTests : TranscriptionFixture
{
    private const string KEY = "sk-test-key-do-not-leak-1234";
    private const string OPENROUTER = "https://openrouter.ai/api/v1";

    private readonly SpeechHandler _speech = new();
    private readonly CapturedLogs _logs = new();

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new() { ["speech"] = _speech };

    // Serilog owns the logger factory and forwards to no other provider, so the test host swaps in a plain factory over the capture.
    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.RemoveAll<ILoggerFactory>();
        services.AddSingleton<ILoggerFactory>(_ => new LoggerFactory([_logs]));
    };

    private ICloudSpeechSessions Sessions => Factory.Services.GetRequiredService<ICloudSpeechSessions>();

    [SetUp]
    public async Task ResetCloud()
    {
        _speech.Reset();
        await UseDbAsync(async db =>
        {
            await db.ServerSettings.ExecuteUpdateAsync(s => s.SetProperty(x => x.CloudSpeechAllowed, true));
            await db.LlmSettings.ExecuteDeleteAsync();
            await db.SpeechModelOffers.ExecuteDeleteAsync();
        });
    }

    [Test]
    public async Task Transcribe_ShouldSendOneWavWithTheModelAndLanguageToTheProvidersAddress()
    {
        var model = await OfferedAsync(new Uri("https://speech.example.test/v1"), "whisper-1");
        await using var session = await Sessions.OpenAsync(model, CancellationToken.None);

        var heard = await session.TranscribeAsync(Samples(1600), ["de", "en"], CancellationToken.None);

        heard.ShouldBe(new PhraseText("hello there", "de"));
        var request = _speech.Seen.ShouldHaveSingleItem();
        (request.Method, request.Uri.ToString(), request.Authorization).ShouldBe((HttpMethod.Post, "https://speech.example.test/v1/audio/transcriptions", $"Bearer {KEY}"));
        var parts = request.Parts();
        (request.Field("model"), request.Field("language"), request.Field("response_format")).ShouldBe(("whisper-1", "de", "json"));
        parts.ContainsKey("provider").ShouldBeFalse();
        var wav = parts["file"];
        wav.Length.ShouldBe(44 + 3200);
        System.Text.Encoding.ASCII.GetString(wav, 0, 4).ShouldBe("RIFF");
        System.Text.Encoding.ASCII.GetString(wav, 8, 8).ShouldBe("WAVEfmt ");
        BinaryPrimitives.ReadInt16LittleEndian(wav.AsSpan(22)).ShouldBe((short)1);
        BinaryPrimitives.ReadInt32LittleEndian(wav.AsSpan(24)).ShouldBe(16000);
        BinaryPrimitives.ReadInt16LittleEndian(wav.AsSpan(34)).ShouldBe((short)16);
        BinaryPrimitives.ReadInt32LittleEndian(wav.AsSpan(40)).ShouldBe(3200);

        // Sample 50 is a quarter of full scale.
        BinaryPrimitives.ReadInt16LittleEndian(wav.AsSpan(44 + 100)).ShouldBe((short)8192);
    }

    [Test]
    public async Task Transcribe_WithNoKnownLanguage_ShouldLeaveTheLanguageFieldOut()
    {
        var model = await OfferedAsync(new Uri("https://speech.example.test/v1"), "whisper-1");
        await using var session = await Sessions.OpenAsync(model, CancellationToken.None);

        var heard = await session.TranscribeAsync(Samples(160), [], CancellationToken.None);

        heard.Language.ShouldBeNull();
        _speech.Seen.Single().Parts().ContainsKey("language").ShouldBeFalse();
    }

    [Test]
    public async Task Transcribe_ShouldSendEachPhrasesOwnFirstLanguage()
    {
        var model = await OfferedAsync(new Uri("https://speech.example.test/v1"), "whisper-1");
        await using var session = await Sessions.OpenAsync(model, CancellationToken.None);

        await session.TranscribeAsync(Samples(160), ["en"], CancellationToken.None);
        await session.TranscribeAsync(Samples(160), ["fr", "en"], CancellationToken.None);

        _speech.Seen.Select(r => r.Field("language")).ShouldBe(["en", "fr"]);
    }

    [TestCase("en-GB", "en")]
    [TestCase(" PT_br ", "pt")]
    [TestCase("yue,zh", "zh")]
    [TestCase("yue", null)]
    [TestCase(",de", "de")]
    public async Task Transcribe_ShouldSendOnlyLanguagesTheEndpointTakes(string codes, string? sent)
    {
        var model = await OfferedAsync(new Uri("https://speech.example.test/v1"), "whisper-1");
        await using var session = await Sessions.OpenAsync(model, CancellationToken.None);

        var heard = await session.TranscribeAsync(Samples(160), codes.Split(','), CancellationToken.None);

        heard.Language.ShouldBe(sent);
        _speech.Seen.Single().Parts().ContainsKey("language").ShouldBe(sent != null);
        if (sent != null)
        {
            _speech.Seen.Single().Field("language").ShouldBe(sent);
        }
    }

    [Test]
    public async Task Transcribe_OnOpenRouterBeforeAnySettingsAreSaved_ShouldSendZeroDataRetention()
    {
        var model = await OfferedAsync(new Uri(OPENROUTER), "openai/whisper-1", ProviderKind.OpenRouter);
        await using var session = await Sessions.OpenAsync(model, CancellationToken.None);

        await session.TranscribeAsync(Samples(160), ["en"], CancellationToken.None);

        _speech.Seen.Single().Parts().ContainsKey("provider").ShouldBeTrue();
    }

    [Test]
    public async Task Transcribe_OnOpenRouterWithTheDenySwitchOn_ShouldSendZeroDataRetention()
    {
        var model = await OfferedAsync(new Uri(OPENROUTER), "openai/whisper-1", ProviderKind.OpenRouter);
        await DenySwitchAsync(true);
        await using var session = await Sessions.OpenAsync(model, CancellationToken.None);

        await session.TranscribeAsync(Samples(160), ["en"], CancellationToken.None);

        var request = _speech.Seen.Single();
        request.Uri.ToString().ShouldBe($"{OPENROUTER}/audio/transcriptions");
        request.Field("provider").ShouldBe("""{"zdr":true,"data_collection":"deny"}""");
        request.Field("model").ShouldBe("openai/whisper-1");
    }

    [Test]
    public async Task Transcribe_OnOpenRouterWithTheDenySwitchOff_ShouldNotSendProviderOptions()
    {
        var model = await OfferedAsync(new Uri(OPENROUTER), "openai/whisper-1", ProviderKind.OpenRouter);
        await DenySwitchAsync(false);
        await using var session = await Sessions.OpenAsync(model, CancellationToken.None);

        await session.TranscribeAsync(Samples(160), ["en"], CancellationToken.None);

        _speech.Seen.Single().Parts().ContainsKey("provider").ShouldBeFalse();
    }

    [Test]
    public async Task Transcribe_OnAnotherProviderWithTheDenySwitchOn_ShouldNotSendProviderOptions()
    {
        var model = await OfferedAsync(new Uri("https://speech.example.test/v1"), "whisper-1");
        await DenySwitchAsync(true);
        await using var session = await Sessions.OpenAsync(model, CancellationToken.None);

        await session.TranscribeAsync(Samples(160), ["en"], CancellationToken.None);

        _speech.Seen.Single().Parts().ContainsKey("provider").ShouldBeFalse();
    }

    [Test]
    public async Task Open_WhileCloudSpeechIsOff_ShouldBeRefusedAndSendNothing()
    {
        var model = await OfferedAsync(new Uri("https://speech.example.test/v1"), "whisper-1");
        await UseDbAsync(db => db.ServerSettings.ExecuteUpdateAsync(s => s.SetProperty(x => x.CloudSpeechAllowed, false)));

        await Should.ThrowAsync<SpeechModelUnavailableException>(async () => await Sessions.OpenAsync(model, CancellationToken.None));

        _speech.Seen.ShouldBeEmpty();
    }

    [Test]
    public async Task Open_WithADeletedProvider_ShouldBeRefused()
    {
        var model = await OfferedAsync(new Uri("https://speech.example.test/v1"), "whisper-1");
        await UseDbAsync(db => db.LlmProviders.ExecuteUpdateAsync(p => p.SetProperty(x => x.DeletedAt, Clock.GetUtcNow())));

        await Should.ThrowAsync<SpeechModelUnavailableException>(async () => await Sessions.OpenAsync(model, CancellationToken.None));
    }

    [Test]
    public async Task Open_WithAnUnknownProvider_ShouldBeRefusedNotSentToAnother()
    {
        await OfferedAsync(new Uri("https://speech.example.test/v1"), "whisper-1");

        await Should.ThrowAsync<SpeechModelUnavailableException>(async () => await Sessions.OpenAsync(SpeechModelRef.Cloud(Guid.NewGuid(), "whisper-1"), CancellationToken.None));

        _speech.Seen.ShouldBeEmpty();
    }

    [Test]
    public async Task Open_WhenTheOfferIsGoneOrNotOffered_ShouldBeRefused()
    {
        var model = await OfferedAsync(new Uri("https://speech.example.test/v1"), "whisper-1");
        await UseDbAsync(db => db.SpeechModelOffers.ExecuteUpdateAsync(o => o.SetProperty(x => x.Offered, false)));
        await Should.ThrowAsync<SpeechModelUnavailableException>(async () => await Sessions.OpenAsync(model, CancellationToken.None));

        await UseDbAsync(db => db.SpeechModelOffers.ExecuteUpdateAsync(o => o.SetProperty(x => x.Offered, true).SetProperty(x => x.DeletedAt, Clock.GetUtcNow())));
        await Should.ThrowAsync<SpeechModelUnavailableException>(async () => await Sessions.OpenAsync(model, CancellationToken.None));
    }

    [Test]
    public async Task Open_WhenTheProviderHasNoUsableAddress_ShouldBeRefused()
    {
        var model = await OfferedAsync(new Uri("https://speech.example.test/v1"), "whisper-1");
        await UseDbAsync(db => db.LlmProviders.ExecuteUpdateAsync(p => p.SetProperty(x => x.BaseUrl, "not an address")));

        await Should.ThrowAsync<SpeechModelUnavailableException>(async () => await Sessions.OpenAsync(model, CancellationToken.None));
    }

    [Test]
    public async Task Open_ForALocalRef_ShouldBeRefused()
    {
        await Should.ThrowAsync<SpeechModelUnavailableException>(async () => await Sessions.OpenAsync(SpeechModelRef.Local("whisper-small"), CancellationToken.None));
    }

    [Test]
    public async Task Transcribe_WithAServerErrorOnce_ShouldTryTheSamePhraseAgainAndSucceed()
    {
        var model = await OfferedAsync(new Uri("https://speech.example.test/v1"), "whisper-1");
        _speech.Respond = n => n == 0 ? SpeechHandler.Json(HttpStatusCode.BadGateway, "{}") : SpeechHandler.Json(HttpStatusCode.OK, SpeechHandler.OK);
        await using var session = await Sessions.OpenAsync(model, CancellationToken.None);

        var heard = await session.TranscribeAsync(Samples(160), ["en"], CancellationToken.None);

        heard.Text.ShouldBe("hello there");
        _speech.Seen.Count.ShouldBe(2);
    }

    [Test]
    public async Task Transcribe_WithAServerErrorTwice_ShouldFailRetryableAfterExactlyTwoRequests()
    {
        var model = await OfferedAsync(new Uri("https://speech.example.test/v1"), "whisper-1");
        _speech.Respond = _ => SpeechHandler.Json(HttpStatusCode.InternalServerError, """{"error":"leaky provider words"}""");
        await using var session = await Sessions.OpenAsync(model, CancellationToken.None);

        var failure = await Should.ThrowAsync<TranscriptionFailedException>(async () => await session.TranscribeAsync(Samples(160), ["en"], CancellationToken.None));

        failure.Retryable.ShouldBeTrue();
        failure.Reason.ShouldNotContain("leaky");
        _speech.Seen.Count.ShouldBe(2);
        session.Usage.AudioMs.ShouldBe(0);
    }

    [Test]
    public async Task Transcribe_WithADroppedConnection_ShouldBeRetriedOnceThenFailRetryable()
    {
        var model = await OfferedAsync(new Uri("https://speech.example.test/v1"), "whisper-1");
        _speech.Respond = _ => throw new HttpRequestException("connection reset");
        await using var session = await Sessions.OpenAsync(model, CancellationToken.None);

        var failure = await Should.ThrowAsync<TranscriptionFailedException>(async () => await session.TranscribeAsync(Samples(160), ["en"], CancellationToken.None));

        failure.Retryable.ShouldBeTrue();
        _speech.Seen.Count.ShouldBe(2);
    }

    [TestCase(HttpStatusCode.Unauthorized, "The cloud provider refused the key.")]
    [TestCase(HttpStatusCode.Forbidden, "The cloud provider refused the key.")]
    [TestCase(HttpStatusCode.RequestEntityTooLarge, "The cloud provider turned the audio down.")]
    [TestCase(HttpStatusCode.PaymentRequired, "The cloud provider says the account has no credit left.")]
    [TestCase(HttpStatusCode.NotFound, "The cloud provider has no speech model with this name.")]
    [TestCase(HttpStatusCode.TooManyRequests, "The cloud provider says there are too many requests.")]
    public async Task Transcribe_WithARefusal_ShouldFailAtOnceWithOurOwnReasonAndNoRetry(HttpStatusCode status, string reason)
    {
        var model = await OfferedAsync(new Uri("https://speech.example.test/v1"), "whisper-1");
        _speech.Respond = _ => SpeechHandler.Json(status, """{"error":{"message":"words from the provider"}}""");
        await using var session = await Sessions.OpenAsync(model, CancellationToken.None);

        var failure = await Should.ThrowAsync<TranscriptionFailedException>(async () => await session.TranscribeAsync(Samples(160), ["en"], CancellationToken.None));

        (failure.Reason, failure.Retryable).ShouldBe((reason, false));
        _speech.Seen.Count.ShouldBe(1);
        failure.ToString().ShouldNotContain(KEY);
        failure.ToString().ShouldNotContain("words from the provider");
    }

    // OpenRouter's multipart parser answers 400 "Invalid multipart/form-data body" to name=file and takes name="file". .NET writes the
    // first form by default, so the quotes are put on here. Checked on the bytes that go out, with every part present.
    [Test]
    public async Task Transcribe_ShouldQuoteEveryPartNameAndFilenameOnTheWire()
    {
        var model = await OfferedAsync(new Uri(OPENROUTER), "openai/whisper-large-v3", ProviderKind.OpenRouter);
        await using var session = await Sessions.OpenAsync(model, CancellationToken.None);

        await session.TranscribeAsync(Samples(160), ["en"], CancellationToken.None);

        var wire = System.Text.Encoding.Latin1.GetString(_speech.Seen.Single().Body);
        var headers = wire.Split("\r\n").Where(line => line.StartsWith("Content-Disposition:", StringComparison.Ordinal)).ToList();
        headers.ShouldBe(
        [
            "Content-Disposition: form-data; name=\"file\"; filename=\"phrase.wav\"",
            "Content-Disposition: form-data; name=\"model\"",
            "Content-Disposition: form-data; name=\"response_format\"",
            "Content-Disposition: form-data; name=\"language\"",
            "Content-Disposition: form-data; name=\"provider\"",
        ]);
        _speech.Seen.Single().Parts().Keys.ShouldBe(["file", "model", "response_format", "language", "provider"], ignoreOrder: true);
    }

    [Test]
    public async Task Transcribe_WithARefusal_ShouldLogTheStatusCodeAndNothingTheProviderSaid()
    {
        var model = await OfferedAsync(new Uri("https://speech.example.test/v1"), "whisper-1");
        _speech.Respond = _ => SpeechHandler.Json(HttpStatusCode.BadRequest, """{"error":{"message":"words from the provider"}}""");
        await using var session = await Sessions.OpenAsync(model, CancellationToken.None);
        var before = _logs.Lines.Count;

        await Should.ThrowAsync<TranscriptionFailedException>(async () => await session.TranscribeAsync(Samples(160), ["en"], CancellationToken.None));

        var line = _logs.Lines.Skip(before).Where(l => l.Message.StartsWith("A cloud speech call failed", StringComparison.Ordinal)).ShouldHaveSingleItem();
        line.Message.ShouldContain("400");
        line.Message.ShouldContain("speech.example.test");
        line.Message.ShouldNotContain("words from the provider");
        line.Message.ShouldNotContain(KEY);
    }

    [TestCase("""{"unexpected":1}""")]
    [TestCase("""{"text":5}""")]
    [TestCase("[]")]
    [TestCase("\"ok\"")]
    [TestCase("null")]
    [TestCase("<html>")]
    public async Task Transcribe_WithAReplyThatIsNotATranscript_ShouldFailWithoutRetry(string reply)
    {
        var model = await OfferedAsync(new Uri("https://speech.example.test/v1"), "whisper-1");
        _speech.Respond = _ => SpeechHandler.Json(HttpStatusCode.OK, reply);
        await using var session = await Sessions.OpenAsync(model, CancellationToken.None);

        var failure = await Should.ThrowAsync<TranscriptionFailedException>(async () => await session.TranscribeAsync(Samples(160), ["en"], CancellationToken.None));

        failure.Retryable.ShouldBeFalse();
        _speech.Seen.Count.ShouldBe(1);
    }

    [Test]
    public async Task Transcribe_WhenTheProviderNeverAnswers_ShouldTryTwiceAndFailRetryable()
    {
        var model = await OfferedAsync(new Uri("https://speech.example.test/v1"), "whisper-1");
        _speech.Hang = true;
        await using var session = await Sessions.OpenAsync(model, CancellationToken.None);

        var running = session.TranscribeAsync(Samples(160), ["en"], CancellationToken.None);
        await Within.SecondsAsync(_speech.WaitForRequestAsync(1));
        Clock.Advance(TimeSpan.FromMinutes(3));
        await Within.SecondsAsync(_speech.WaitForRequestAsync(2));
        Clock.Advance(TimeSpan.FromMinutes(3));

        var failure = await Should.ThrowAsync<TranscriptionFailedException>(async () => await Within.SecondsAsync(running));
        failure.Retryable.ShouldBeTrue();
        _speech.Seen.Count.ShouldBe(2);
    }

    [Test]
    public async Task Transcribe_WhenCancelled_ShouldStopAtOnceWithoutAnotherRequest()
    {
        var model = await OfferedAsync(new Uri("https://speech.example.test/v1"), "whisper-1");
        _speech.Hang = true;
        await using var session = await Sessions.OpenAsync(model, CancellationToken.None);
        using var cancel = new CancellationTokenSource();

        var running = session.TranscribeAsync(Samples(160), ["en"], cancel.Token);
        await Within.SecondsAsync(_speech.WaitForRequestAsync(1));
        await cancel.CancelAsync();

        await Should.ThrowAsync<OperationCanceledException>(async () => await Within.SecondsAsync(running));
        _speech.Seen.Count.ShouldBe(1);
    }

    [Test]
    public async Task Usage_ShouldSumTheAudioOfEveryPhraseAndTheCostTheProviderReported()
    {
        var model = await OfferedAsync(new Uri(OPENROUTER), "openai/whisper-1", ProviderKind.OpenRouter);
        _speech.Respond = _ => SpeechHandler.Json(HttpStatusCode.OK, """{"text":"x","usage":{"cost":0.0025,"seconds":1}}""");
        await using var session = await Sessions.OpenAsync(model, CancellationToken.None);

        await session.TranscribeAsync(Samples(16000), ["en"], CancellationToken.None);
        await session.TranscribeAsync(Samples(8000), ["en"], CancellationToken.None);

        session.Usage.ShouldBe(new SpeechUsage(1500, 0.005m, CostSource.Reported));
    }

    [Test]
    public async Task Usage_WhenTheProviderReportsNoCost_ShouldBeUnknownWithTheAudioStillCounted()
    {
        var model = await OfferedAsync(new Uri("https://speech.example.test/v1"), "whisper-1");
        await using var session = await Sessions.OpenAsync(model, CancellationToken.None);

        await session.TranscribeAsync(Samples(16000), ["en"], CancellationToken.None);
        await session.TranscribeAsync(Samples(16000), ["en"], CancellationToken.None);

        session.Usage.ShouldBe(new SpeechUsage(2000, null, CostSource.Unknown));
    }

    [Test]
    public async Task Usage_WhenOnlySomePhrasesReportACost_ShouldNotUnderstateItAsAWholeFigure()
    {
        var model = await OfferedAsync(new Uri(OPENROUTER), "openai/whisper-1", ProviderKind.OpenRouter);
        _speech.Respond = n => SpeechHandler.Json(HttpStatusCode.OK, n == 0 ? """{"text":"x","usage":{"cost":0.01}}""" : """{"text":"y"}""");
        await using var session = await Sessions.OpenAsync(model, CancellationToken.None);

        await session.TranscribeAsync(Samples(16000), ["en"], CancellationToken.None);
        await session.TranscribeAsync(Samples(16000), ["en"], CancellationToken.None);

        session.Usage.ShouldBe(new SpeechUsage(2000, null, CostSource.Unknown));
    }

    [Test]
    public async Task Session_ToString_ShouldNotCarryTheKey()
    {
        var model = await OfferedAsync(new Uri("https://speech.example.test/v1"), "whisper-1");
        await using var session = await Sessions.OpenAsync(model, CancellationToken.None);

        (session.ToString() ?? string.Empty).ShouldNotContain(KEY);
        session.EngineLabel.ShouldNotContain(KEY);
    }

    private Task DenySwitchAsync(bool deny) => UseDbAsync(db =>
    {
        db.LlmSettings.Add(new LlmSettingsRow { DenyDataCollection = deny });
        return db.SaveChangesAsync();
    });

    private static float[] Samples(int count) => [.. Enumerable.Range(0, count).Select(i => (i % 100) / 200f)];

    private async Task UseDbAsync(Func<AppDbContext, Task> action)
    {
        using var scope = Factory.Services.CreateScope();
        await action(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    // A provider with a key, and this model offered on it. Earlier providers are removed first so each test has exactly one.
    private async Task<SpeechModelRef> OfferedAsync(Uri baseUrl, string modelId, ProviderKind kind = ProviderKind.Custom)
    {
        await UseDbAsync(db => db.LlmProviders.ExecuteDeleteAsync());
        var provider = await new AiKit(Factory.Services, Clock).ProviderAsync(
            p =>
            {
                p.Kind = kind;
                p.Where = ModelWhere.Cloud;
                p.BaseUrl = baseUrl.ToString().TrimEnd('/');
            },
            KEY);
        var model = SpeechModelRef.Cloud(provider.Id, modelId);
        await UseDbAsync(db =>
        {
            db.SpeechModelOffers.Add(new SpeechModelOffer { Ref = model.ToString(), IsCloud = true, ProviderId = provider.Id, ModelId = modelId, Label = modelId, Offered = true, AddedAt = Clock.GetUtcNow() });
            return db.SaveChangesAsync();
        });
        return model;
    }
}
