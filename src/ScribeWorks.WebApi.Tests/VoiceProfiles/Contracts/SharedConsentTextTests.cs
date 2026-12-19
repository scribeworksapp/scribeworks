using ScribeWorks.WebApi.Features.VoiceProfiles;
using ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Contracts;

public class SharedConsentTextTests
{
    private const string PHRASE = "the EU or EEA, the UK, Switzerland, Illinois, Texas, Washington or Colorado";

    [Test]
    public void For_ShouldGiveTheWordsOfW5AndW6()
    {
        var block = SharedConsentText.For("scribe.example.com", 12, 14, PHRASE, "https://scribe.example.com/retention-policy");

        block.Version.ShouldBe("shared-1");
        block.Title.ShouldBe("Be named in your colleagues' recordings");
        block.Intro.ShouldBe("Your voice profile names you in your own recordings. Sign here to let ScribeWorks use the same voice print, a biometric identifier, in your colleagues' recordings too. You don't need to read the passages again.");
        block.CreateIntro.ShouldBe("ScribeWorks will make a voice print from a short sample of your voice. A voice print is a biometric identifier: a set of numbers that describes how you sound, not a recording.");
        block.Paragraphs.ShouldBe(
        [
            "What it's for: to label you in your own transcripts, and to put your name on your voice in recordings made by anyone on this server. It's never used to sign you in, and it's never sold or given to anyone.",
            "Who will know: everyone who can open one of those recordings sees your name in it, and can tell that you have a voice profile. Your name also appears in its summaries, exports and anything else made from the transcript.",
            "Whose recordings: everyone with an account on scribe.example.com, 14 people today. People who join later are included. If your admin turns this off and on again, your choice still counts.",
            "Where it's kept: on scribe.example.com and on your own phones signed in to it, never on a colleague's phone. The sample audio is deleted as soon as the print is made.",
            "Changing your mind: in Settings › Voice profile you can go back to your own recordings only, or delete the profile. Either one stops the matching at once. If you do neither, the print is deleted 12 months after you last sign in.",
        ]);
        block.TickLabel.ShouldBe("I agree to being named in recordings made by anyone on this server");
        block.ResidenceLabel.ShouldBe("I live and work outside the EU or EEA, the UK, Switzerland, Illinois, Texas, Washington or Colorado, and I'll go back to My recordings only if that changes");
        block.ResidenceHelp.ShouldBe("If you can't tick this one, choose My recordings only.");
        block.SignLabel.ShouldBe("Type your full name to sign");
        block.AgreeLabel.ShouldBe("Sign");
        block.PolicyUrl.ShouldBe("https://scribe.example.com/retention-policy");
        block.LawUrl.ShouldBe(VoiceConsentText.LAW_PAGE);
    }

    [Test]
    public void For_WithOnePersonAndOneMonth_ShouldUseTheSingular()
    {
        var text = string.Join(' ', SharedConsentText.For("scribe.example.com", 1, 1, PHRASE).Paragraphs);

        text.ShouldContain("scribe.example.com, 1 person today");
        text.ShouldContain("deleted 1 month after you last sign in");
    }

    [Test]
    public void HashOf_ShouldChange_WhenAnyHashedWordChanges()
    {
        var block = SharedConsentText.For("scribe.example.com", 12, 14, PHRASE);
        var hash = SharedConsentText.HashOf(block);

        hash.ShouldMatch("^[0-9a-f]{64}$");
        foreach (var edited in new[]
        {
            block with { Title = block.Title + " " },
            block with { Intro = block.Intro + " " },
            block with { CreateIntro = block.CreateIntro + " " },
            block with { Paragraphs = [.. block.Paragraphs.Take(4), block.Paragraphs[4] + " "] },
            block with { TickLabel = block.TickLabel + " " },
            block with { ResidenceLabel = block.ResidenceLabel + " " },
            block with { ResidenceHelp = block.ResidenceHelp + " " },
            block with { SignLabel = block.SignLabel + " " },
            block with { AgreeLabel = block.AgreeLabel + " " },
        })
        {
            SharedConsentText.HashOf(edited).ShouldNotBe(hash);
        }
    }

    [Test]
    public void HashOf_ShouldNotChange_WhenOnlyTheLinksChange()
    {
        var block = SharedConsentText.For("scribe.example.com", 12, 14, PHRASE);

        SharedConsentText.HashOf(block).ShouldBe(SharedConsentText.HashOf(block with { PolicyUrl = "https://x.example/policy", LawUrl = "https://x.example/law" }));
    }

    [Test]
    public void Hash_ShouldLeaveOutThePeopleCountThatTheShownTextHolds()
    {
        var recorded = SharedConsentText.Hash("scribe.example.com", 12, PHRASE);

        recorded.ShouldMatch("^[0-9a-f]{64}$");
        recorded.ShouldBe(SharedConsentText.Hash("scribe.example.com", 12, PHRASE));
        SharedConsentText.For("scribe.example.com", 12, 14, PHRASE).Paragraphs.ShouldContain(p => p.Contains(", 14 people today."));
        SharedConsentText.HashOf(SharedConsentText.For("scribe.example.com", 12, 14, PHRASE)).ShouldNotBe(recorded);
        SharedConsentText.HashOf(SharedConsentText.For("scribe.example.com", 12, 14, PHRASE))
            .ShouldNotBe(SharedConsentText.HashOf(SharedConsentText.For("scribe.example.com", 12, 15, PHRASE)));
    }

    [Test]
    public void Hash_WhenPlacesMonthsOrServerChange_ShouldChange()
    {
        var hash = SharedConsentText.Hash("scribe.example.com", 12, PHRASE);

        SharedConsentText.Hash("scribe.example.com", 12, "the EU or EEA").ShouldNotBe(hash);
        SharedConsentText.Hash("scribe.example.com", 6, PHRASE).ShouldNotBe(hash);
        SharedConsentText.Hash("notes.example.org", 12, PHRASE).ShouldNotBe(hash);
    }

    [Test]
    public void Version_ShouldBeTheOneConstant()
    {
        SharedConsentText.Version.ShouldBe(SharedConsentVersion.Current);
    }
}
