using ScribeWorks.WebApi.Features.VoiceProfiles;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Contracts;

public class VoiceConsentTextTests
{
    [Test]
    public void Hash_ShouldChange_WhenAParagraphChanges()
    {
        var block = VoiceConsentText.For("scribe.example.com", 12);
        var edited = block with { Paragraphs = [.. block.Paragraphs.Take(4), block.Paragraphs[4] + " "] };

        VoiceConsentText.HashOf(edited).ShouldNotBe(VoiceConsentText.HashOf(block));
        VoiceConsentText.HashOf(block).ShouldMatch("^[0-9a-f]{64}$");
        VoiceConsentText.HashOf(block).ShouldBe(VoiceConsentText.Hash("scribe.example.com", 12));
        VoiceConsentText.HashOf(block).ShouldBe(VoiceConsentText.HashOf(VoiceConsentText.For("scribe.example.com", 12, "https://x.example/policy")));
    }

    [Test]
    public void Paragraphs_ShouldNameTheHostAndTheUnusedMonths()
    {
        var text = string.Join(' ', VoiceConsentText.For("notes.example.org", 6).Paragraphs);

        text.ShouldContain("notes.example.org");
        text.ShouldContain("6 months");
        string.Join(' ', VoiceConsentText.For("notes.example.org", 1).Paragraphs).ShouldContain("1 month after");
    }

    [Test]
    public void Paragraphs_ShouldSayVoicePrintBiometricIdentifierAndNeverSold()
    {
        var text = string.Join(' ', VoiceConsentText.For("scribe.example.com", 12).Paragraphs);

        text.ShouldContain("voice print");
        text.ShouldContain("biometric identifier");
        text.ShouldContain("never sold or shared");
    }

    [Test]
    public void For_ScribeExampleCom12_ShouldGiveTheMockUpsParagraphs()
    {
        var block = VoiceConsentText.For("scribe.example.com", 12);

        block.Version.ShouldBe("1");
        block.Title.ShouldBe("Create your voice profile");
        block.Paragraphs.ShouldBe(
        [
            "ScribeWorks will make a voice print from a short sample of your voice. A voice print is a biometric identifier: a set of numbers that describes how you sound, not a recording.",
            "What it's for: only to label you in your own transcripts. It's never used to sign you in or to recognise you in other people's recordings, and it's never sold or shared.",
            "Where it's kept: on scribe.example.com and on your phones signed in to it. The sample audio is deleted as soon as the print is made.",
            "How long: until you delete it, or 12 months after you last sign in.",
            "How to delete it: Settings › Voice profile › Delete, on the web or a phone. It's removed from the server at once and from your phones at their next sync.",
        ]);
        block.TickLabel.ShouldBe("I agree to ScribeWorks making and keeping my voice print as described");
        block.SignLabel.ShouldBe("Type your full name to sign");
        block.AgreeLabel.ShouldBe("Sign and create my profile");
    }
}
