using ScribeWorks.WebApi.Features.CleanupSettings.Contracts;

namespace ScribeWorks.WebApi.Features.CleanupSettings;

// W11: the three modes with the same sentence shown in each, from the raw words as the phone's transcription writes them.
public static class CleanupModeExamples
{
    public const string RAW = "um so so the main thing this week is uh the blob store for hal yard";

    public static readonly IReadOnlyList<CleanupModeView> Modes =
    [
        new("verbatim", "Verbatim", "Every word kept. Fixes punctuation, casing and vocabulary words.", "Um, so, so the main thing this week is, uh, the blob store for Halyard."),
        new("light", "Light", "Also removes fillers, repeats and false starts. Adds paragraphs.", "The main thing this week is the blob store for Halyard."),
        new("polished", "Polished", "Also smooths broken sentences and grammar. Never adds facts.", "This week's main topic is the blob store for Halyard."),
    ];
}
