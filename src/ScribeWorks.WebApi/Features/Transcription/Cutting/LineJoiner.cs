using System.Text.RegularExpressions;

namespace ScribeWorks.WebApi.Features.Transcription.Cutting;

// Port of the phone's lineJoiner.ts. Takes lines in time order and emits them, joined where one speaker's sentence was cut in pieces:
// the same language, a first piece that has not ended a sentence (or ends in a bare full stop before a piece that starts lowercase,
// and loses that stop), a gap under a second, and at most 30 s in all. The server's lines have no speaker yet, so every pair is the
// same speaker.
internal sealed partial class LineJoiner(Action<SegmentLine> onLine)
{
    private const int MAX_GAP_MS = 1000;
    private const int MAX_LINE_MS = 30000;

    private SegmentLine? _held;

    public void Push(SegmentLine segment)
    {
        if (_held is not null && BelongsTogether(_held, segment))
        {
            var held = _held;
            var text = StopBeforeLowercase(held, segment) ? held.Text[..^1] : held.Text;
            // An unknown language takes the one the next piece heard.
            var language = !string.IsNullOrEmpty(held.Language) || string.IsNullOrEmpty(segment.Language) ? held.Language : segment.Language;
            _held = held with { EndMs = segment.EndMs, Text = $"{text} {segment.Text}", Language = language };
            return;
        }
        Flush();
        _held = segment;
    }

    // Emits any line still held. The next push starts a new line, so nothing joins across a flush.
    public void Flush()
    {
        if (_held is null)
        {
            return;
        }
        var line = _held;
        _held = null;
        onLine(line);
    }

    private static bool EndsSentence(string text) => SentenceEnd().IsMatch(Closers().Replace(text, ""));

    private static bool StopBeforeLowercase(SegmentLine held, SegmentLine next) =>
        BareStop().IsMatch(held.Text) && StartsLowercase().IsMatch(next.Text.TrimStart());

    private static bool SameLanguage(SegmentLine a, SegmentLine b) =>
        string.IsNullOrEmpty(a.Language) || string.IsNullOrEmpty(b.Language) || a.Language == b.Language;

    private static bool BelongsTogether(SegmentLine held, SegmentLine next) =>
        SameLanguage(held, next)
        && (!EndsSentence(held.Text) || StopBeforeLowercase(held, next))
        && next.StartMs - held.EndMs < MAX_GAP_MS
        && next.EndMs - held.StartMs <= MAX_LINE_MS;

    [GeneratedRegex("[\\s\"'\u201D\u2019\u00BB)\\]}\uFF09\uFF3D\uFF5D\u300D\u300F\u3011]+\\z")]
    private static partial Regex Closers();

    [GeneratedRegex("[.?!\u2026\u3002\uFF1F\uFF01]\\z")]
    private static partial Regex SentenceEnd();

    // Whisper ends every phrase with a full stop, even one the 15 s cap cut mid-sentence.
    [GeneratedRegex(@"[^.]\.\z")]
    private static partial Regex BareStop();

    [GeneratedRegex(@"^\p{Ll}")]
    private static partial Regex StartsLowercase();
}
