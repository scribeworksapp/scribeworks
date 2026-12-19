using System.Security.Cryptography;
using System.Text;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

/// <summary>
/// The consent a person signs to be named in colleagues' recordings (W5, W6). A change to any word is a new version and everyone
/// who signed it signs again, so change the version with the text. The hash covers the rendered title, both intros, paragraphs and
/// labels, not the links.
/// </summary>
public static class SharedConsentText
{
    public const string Version = SharedConsentVersion.Current;

    private const string TITLE = "Be named in your colleagues' recordings";
    private const string INTRO = "Your voice profile names you in your own recordings. Sign here to let ScribeWorks use the same voice print, a biometric identifier, in your colleagues' recordings too. You don't need to read the passages again.";
    private const string CREATE_INTRO = "ScribeWorks will make a voice print from a short sample of your voice. A voice print is a biometric identifier: a set of numbers that describes how you sound, not a recording.";
    private const string TICK_LABEL = "I agree to being named in recordings made by anyone on this server";
    private const string RESIDENCE_HELP = "If you can't tick this one, choose My recordings only.";
    private const string SIGN_LABEL = "Type your full name to sign";
    private const string AGREE_LABEL = "Sign";

    /// <summary>
    /// The consent as shown for this server. placesPhrase is the admin's list as one phrase ("the EU or EEA, the UK, Switzerland or
    /// Colorado"); peopleCount is the people with an account today; policyUrl is the admin's link, if any.
    /// </summary>
    public static SharedConsentBlock For(string serverName, int unusedMonths, int peopleCount, string placesPhrase, string? policyUrl = null)
        => Build(serverName, unusedMonths, peopleCount == 1 ? "1 person" : $"{peopleCount} people", placesPhrase, policyUrl);

    /// <summary>
    /// The hash a signed consent records: the text for this server, months and places, with the number of people left out because it
    /// changes daily and isn't recorded.
    /// </summary>
    public static string Hash(string serverName, int unusedMonths, string placesPhrase) => HashOf(Build(serverName, unusedMonths, null, placesPhrase, null));

    // people is "14 people today"'s count part, or null to leave the count out of the "Whose recordings" paragraph.
    private static SharedConsentBlock Build(string serverName, int unusedMonths, string? people, string placesPhrase, string? policyUrl)
    {
        var months = unusedMonths == 1 ? "1 month" : $"{unusedMonths} months";
        var count = people == null ? "" : $", {people} today";
        return new SharedConsentBlock(
            Version,
            TITLE,
            INTRO,
            [
                "What it's for: to label you in your own transcripts, and to put your name on your voice in recordings made by anyone on this server. It's never used to sign you in, and it's never sold or given to anyone.",
                "Who will know: everyone who can open one of those recordings sees your name in it, and can tell that you have a voice profile. Your name also appears in its summaries, exports and anything else made from the transcript.",
                $"Whose recordings: everyone with an account on {serverName}{count}. People who join later are included. If your admin turns this off and on again, your choice still counts.",
                $"Where it's kept: on {serverName} and on your own phones signed in to it, never on a colleague's phone. The sample audio is deleted as soon as the print is made.",
                $"Changing your mind: in Settings › Voice profile you can go back to your own recordings only, or delete the profile. Either one stops the matching at once. If you do neither, the print is deleted {months} after you last sign in.",
            ],
            CREATE_INTRO,
            TICK_LABEL,
            $"I live and work outside {placesPhrase}, and I'll go back to My recordings only if that changes",
            RESIDENCE_HELP,
            SIGN_LABEL,
            AGREE_LABEL,
            policyUrl,
            VoiceConsentText.LAW_PAGE);
    }

    /// <summary>The SHA-256 (lower-case hex) of the title, both intros, paragraphs and labels, one per line, as the block holds them. Use <see cref="Hash"/> for what a signature records.</summary>
    public static string HashOf(SharedConsentBlock block)
    {
        var text = string.Join(
            '\n',
            [block.Title, block.Intro, block.CreateIntro, .. block.Paragraphs, block.TickLabel, block.ResidenceLabel, block.ResidenceHelp, block.SignLabel, block.AgreeLabel]);
        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text)));
    }
}
