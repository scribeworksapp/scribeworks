namespace ScribeWorks.WebApi.Features.Speakers.Engine;

// The only place the server's speaker numbers live. The twin is src/ScribeWorks.Mobile/src/core/speakers/speakerTuning.ts: keep
// the values the same.
public static class SpeakerTuning
{
    public const int WINDOW_MS = 600_000;
    public const double JOIN_THRESHOLD = 0.5;
    public const double FOLD_MIN_SHARE = 0.02;
    public const double FOLD_MIN_SECONDS = 10;
    public const int MIN_PIECE_MS = 1000;
}
