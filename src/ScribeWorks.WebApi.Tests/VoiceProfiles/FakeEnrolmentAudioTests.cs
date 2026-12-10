using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles;

[TestFixture]
public class FakeEnrolmentAudioTests
{
    [Test]
    public async Task Read_OfFloatBytes_ShouldGiveTheSamples()
    {
        using var body = new MemoryStream(FakeEnrolmentAudio.BytesOf(0.5f, -0.25f, 3f));

        var samples = await new FakeEnrolmentAudio().ReadAsync(body, "audio/wav", CancellationToken.None);

        samples.ShouldBe([0.5f, -0.25f, 3f]);
    }

    [TestCase(0)]
    [TestCase(5)]
    public async Task Read_OfEmptyOrOddBody_ShouldBeBadAudio(int length)
    {
        using var body = new MemoryStream(new byte[length]);

        var thrown = await Should.ThrowAsync<BadRequestException>(() => new FakeEnrolmentAudio().ReadAsync(body, "audio/wav", CancellationToken.None));

        thrown.Message.ShouldBe("bad_audio");
    }
}
