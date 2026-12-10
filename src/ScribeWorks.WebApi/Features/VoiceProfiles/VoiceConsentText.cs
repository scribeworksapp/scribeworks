using System.Security.Cryptography;
using System.Text;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

namespace ScribeWorks.WebApi.Features.VoiceProfiles;

/// <summary>
/// The consent a person signs before a voice profile is made (V2). Version "1". A change to any word is a new version and
/// everyone signs again, so change the version with the text. The hash covers the rendered title, paragraphs and labels, not the
/// links.
/// </summary>
public static class VoiceConsentText
{
    public const string Version = "1";
#pragma warning disable S1075 // the docs page is a fixed public address, the same in every deployment
    public const string LawUrl = "https://docs.scribeworks.app/admin/voice-profiles-law/";
#pragma warning restore S1075

    private const string TITLE = "Create your voice profile";
    private const string TICK_LABEL = "I agree to ScribeWorks making and keeping my voice print as described";
    private const string SIGN_LABEL = "Type your full name to sign";
    private const string AGREE_LABEL = "Sign and create my profile";

    /// <summary>The consent as shown for this server and its unused-months setting; policyUrl is the admin's link, if any.</summary>
    public static VoiceConsentBlock For(string serverName, int unusedMonths, string? policyUrl = null)
    {
        var months = unusedMonths == 1 ? "1 month" : $"{unusedMonths} months";
        return new VoiceConsentBlock(
            Version,
            TITLE,
            [
                "ScribeWorks will make a voice print from a short sample of your voice. A voice print is a biometric identifier: a set of numbers that describes how you sound, not a recording.",
                "What it's for: only to label you in your own transcripts. It's never used to sign you in or to recognise you in other people's recordings, and it's never sold or shared.",
                $"Where it's kept: on {serverName} and on your phones signed in to it. The sample audio is deleted as soon as the print is made.",
                $"How long: until you delete it, or {months} after you last sign in.",
                "How to delete it: Settings › Voice profile › Delete, on the web or a phone. It's removed from the server at once and from your phones at their next sync.",
            ],
            TICK_LABEL,
            SIGN_LABEL,
            AGREE_LABEL,
            policyUrl,
            LawUrl);
    }

    /// <summary>The hash of the consent as rendered for this server and months, which is what a signed consent records.</summary>
    public static string Hash(string serverName, int unusedMonths) => HashOf(For(serverName, unusedMonths));

    /// <summary>The SHA-256 (lower-case hex) of the rendered title, paragraphs and labels, one per line.</summary>
    public static string HashOf(VoiceConsentBlock block)
    {
        var text = string.Join('\n', [block.Title, .. block.Paragraphs, block.TickLabel, block.SignLabel, block.AgreeLabel]);
        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text)));
    }
}
