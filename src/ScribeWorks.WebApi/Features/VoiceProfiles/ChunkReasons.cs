namespace ScribeWorks.WebApi.Features.VoiceProfiles;

/// <summary>Why a passage part was turned down, in one wording for web and phone (V2).</summary>
public static class ChunkReasons
{
    public const string TOO_QUIET = "too_quiet";
    public const string TOO_LOUD = "too_loud";
    public const string TOO_NOISY = "too_noisy";
    public const string CLIPPED = "clipped";
    public const string ANOTHER_VOICE = "another_voice";
    public const string TOO_SHORT = "too_short";
    public const string NOT_ALIKE = "not_alike";

    /// <summary>The words for a reason code; null for null. An unknown code is a bug in the caller.</summary>
    public static string? LabelOf(string? code) => code switch
    {
        null => null,
        TOO_QUIET => "Too quiet — move closer",
        TOO_LOUD => "Too loud — move back a little",
        TOO_NOISY => "Too noisy — find a quieter place",
        CLIPPED => "Distorted — move a little further from the microphone",
        ANOTHER_VOICE => "We heard another voice",
        TOO_SHORT => "Too little speech — keep reading",
        NOT_ALIKE => "That part doesn't sound like the rest — read it again",
        _ => throw new ArgumentOutOfRangeException(nameof(code), code, "Not a chunk reason."),
    };
}
