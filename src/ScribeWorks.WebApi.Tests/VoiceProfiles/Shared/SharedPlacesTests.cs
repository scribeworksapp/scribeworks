using ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Shared;

[TestFixture]
public class SharedPlacesTests
{
    [Test]
    public void Phrase_ForTheSevenDefaultPlaces_ShouldReadWordForWord()
    {
        SharedPlaces.Phrase(SharedPlaces.Defaults).ShouldBe("the EU or EEA, the UK, Switzerland, Illinois, Texas, Washington or Colorado");
    }

    [Test]
    public void Phrase_ForTwoPlaces_ShouldJoinWithOr()
    {
        SharedPlaces.Phrase(["Illinois", "Texas"]).ShouldBe("Illinois or Texas");
    }

    [Test]
    public void Phrase_ForOnePlace_ShouldBeThatPlace()
    {
        SharedPlaces.Phrase(["United Kingdom"]).ShouldBe("the UK");
    }

    [Test]
    public void Parse_WhenNeverSaved_ShouldBeTheDefaults()
    {
        SharedPlaces.Parse(null).ShouldBe(SharedPlaces.Defaults);
    }

    [Test]
    public void Join_ThenParse_ShouldRoundTrip()
    {
        SharedPlaces.Parse(SharedPlaces.Join(["Japan", "South Korea"])).ShouldBe(["Japan", "South Korea"]);
    }
}
