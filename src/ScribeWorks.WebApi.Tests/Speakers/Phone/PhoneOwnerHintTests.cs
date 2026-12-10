using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Speakers;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Tests.Speakers.Phone;

[TestFixture]
public class PhoneOwnerHintTests : PhoneSpeakersFixture
{
    private const string SHA = "53cab20b00000000000000000000000000000000000000000000000000004574";

    private static PhoneSpeakersInput Block(PhoneOwnerHint? owner) => new(
        "pyannote-segmentation-3.0",
        null,
        3,
        [new PhoneSpeakerName(1, "Lena")],
        [new PhoneTurnInput(0, 1000, 1), new PhoneTurnInput(1000, 2000, 2), new PhoneTurnInput(2000, 3000, 3)],
        owner);

    private static void Validate(PhoneOwnerHint? owner) => PhoneSpeakersRules.Validate(Block(owner), [1, 2], 2);

    [TestCase(0)]
    [TestCase(4)]
    public void Validate_WhenOwnerNumberOutsideCount_ShouldBeInvalidRequest(int number)
    {
        Should.Throw<BadRequestException>(() => Validate(new PhoneOwnerHint(number, 0.5, SHA))).Message.ShouldBe("invalid_request");
    }

    [TestCase(1.01)]
    [TestCase(-1.01)]
    [TestCase(double.NaN)]
    public void Validate_WhenOwnerScoreOutsideMinusOneToOne_ShouldBeInvalidRequest(double score)
    {
        Should.Throw<BadRequestException>(() => Validate(new PhoneOwnerHint(2, score, SHA))).Message.ShouldBe("invalid_request");
    }

    [TestCase(null)]
    [TestCase("")]
    [TestCase("53CAB20B00000000000000000000000000000000000000000000000000004574")]
    [TestCase("53cab20b")]
    [TestCase("g3cab20b00000000000000000000000000000000000000000000000000004574")]
    public void Validate_WhenOwnerModelShaNotLowercaseHex_ShouldBeInvalidRequest(string? sha)
    {
        Should.Throw<BadRequestException>(() => Validate(new PhoneOwnerHint(2, 0.5, sha))).Message.ShouldBe("invalid_request");
    }

    [Test]
    public void Validate_WhenOwnerMissing_ShouldPass()
    {
        Should.NotThrow(() => Validate(null));
    }

    [TestCase(-1.0)]
    [TestCase(1.0)]
    public void Validate_WhenOwnerScoreAtTheEdge_ShouldPass(double score)
    {
        Should.NotThrow(() => Validate(new PhoneOwnerHint(3, score, SHA)));
    }

    [Test]
    public async Task Create_WithTheC5GoldenOwner_ShouldBe201()
    {
        var response = await Client.PostAsJsonAsync("/api/recordings", CreateBody("owner-hint-201"));

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
    }

    [Test]
    public async Task Create_WithAnOwnerOutsideTheCount_ShouldBe400InvalidRequest()
    {
        var body = CreateBody("owner-hint-400");
        body["speakers"]!["owner"]!["number"] = 9;

        var response = await Client.PostAsJsonAsync("/api/recordings", body);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }
}
