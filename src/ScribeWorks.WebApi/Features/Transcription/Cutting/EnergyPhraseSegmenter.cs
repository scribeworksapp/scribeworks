namespace ScribeWorks.WebApi.Features.Transcription.Cutting;

// A port of the phone's phraseSegmenter.ts, name for name and value for value (constants keep the phone's names and values).
//
// An energy voice detector that cuts 16 kHz mono audio into phrases. The level of a frame is measured after a first-order high-pass.
// The room's level is the 10th percentile of the last 10 s of frame levels: speech starts when a few frames in a row rise over twice
// that, and a frame counts as silent when it drops under 1.4 times it. A pause of TRAILING_SILENCE_FRAMES ends the phrase. A phrase
// that reaches MAX_PHRASE_SAMPLES is cut at its quietest moment in the last SPLIT_WINDOW_FRAMES, and the audio after the cut carries on
// as the next phrase. A finished phrase is held, with the silence after it, until the next one starts: if that is within MERGE_GAP_MS
// and the two fit the cap, they go on as one phrase. The cut samples are the raw audio; only the level is measured after the high-pass.
//
// Float maths follow the phone's: the high-pass is rounded to 32 bits after each product and difference (Math.fround there), levels are
// sums of squares in double.
internal sealed class EnergyPhraseSegmenter(int originMs, Action<Phrase> onPhrase) : IPhraseSegmenter
{
    public const int TARGET_RATE = 16000;
    public const int FRAME_SAMPLES = 320; // 20 ms
    public const int START_FRAMES = 3;
    public const int PREROLL_FRAMES = 10;
    public const int TRAILING_SILENCE_FRAMES = 15; // 300 ms
    public const int MAX_PHRASE_SAMPLES = 15 * TARGET_RATE;
    public const int SPLIT_WINDOW_FRAMES = 100; // 2 s: a capped phrase ends between 13 and 15 s
    public const int MERGE_GAP_MS = 1000;

    private const double HIGH_PASS = 0.9700000286102295; // Math.fround(0.97)
    private const double ROLL_START = 2;
    private const double ROLL_STOP = 1.4;

    // A phrase that starts later can begin at most this many frames before the frame being read: a pre-roll and a loud run.
    private const int START_REACH_FRAMES = PREROLL_FRAMES + START_FRAMES;

    private sealed record Piece(int Start, int End, List<float[]> Frames);

    private sealed record QuietFrame(float[] Frame, double Level);

    private readonly RollingFloor _room = new();
    private float[] _pending = new float[FRAME_SAMPLES];
    private int _pendingCount;
    private int _framesSeen;
    private float? _previous; // the last sample of the frame before, for the high-pass

    // Frames not in a phrase: the last few (the pre-roll), and all those since the held phrase ended.
    private List<QuietFrame> _quiet = [];
    private int _quietFrom;
    private int _loudRun;
    private int _preroll;

    private bool _inPhrase;
    private int _start;
    private List<float[]> _chunks = [];
    private List<double> _levels = []; // each frame's level after the high-pass, for the split
    private int _silentRun;
    private List<float[]>? _joining; // the silence between the held phrase and the open piece, when they may join

    private Piece? _held;

    public void Push(ReadOnlySpan<float> samples16k)
    {
        foreach (var sample in samples16k)
        {
            _pending[_pendingCount++] = sample;
            if (_pendingCount == FRAME_SAMPLES)
            {
                var frame = _pending;
                _pending = new float[FRAME_SAMPLES];
                _pendingCount = 0;
                FrameIn(frame);
            }
        }
    }

    // Ends an open phrase (the audio ran out).
    public void Flush()
    {
        if (_inPhrase)
        {
            Finish(_framesSeen);
            _inPhrase = false;
        }
        Release();
        _pending = new float[FRAME_SAMPLES];
        _pendingCount = 0;
    }

    private int MsAt(int frameIndex) => originMs + (int)((long)frameIndex * FRAME_SAMPLES * 1000 / TARGET_RATE);

    private void Release()
    {
        if (_held is null)
        {
            return;
        }
        var held = _held;
        var samples = new float[held.Frames.Sum(f => f.Length)];
        var at = 0;
        foreach (var frame in held.Frames)
        {
            frame.CopyTo(samples, at);
            at += frame.Length;
        }
        _held = null;
        _joining = null;
        onPhrase(new Phrase(MsAt(held.Start), MsAt(held.End), samples));
    }

    // A piece is finished: it joins the held phrase when it started within the gap and the whole fits the cap.
    private void Finish(int end)
    {
        var piece = new Piece(_start, end, _chunks);
        if (_held is not null && _joining is not null && (end - _held.Start) * FRAME_SAMPLES <= MAX_PHRASE_SAMPLES)
        {
            _held = new Piece(_held.Start, end, [.. _held.Frames, .. _joining, .. piece.Frames]);
        }
        else
        {
            Release();
            _held = piece;
        }
        _joining = null;
        _chunks = [];
        _levels = [];
        _quiet = [];
        _quietFrom = end;
    }

    // The open piece starts at `at`; the held phrase may join it.
    private void Begin(int at, List<float[]> lead)
    {
        _start = at;
        _chunks = lead;
        _joining = null;
        if (_held is null)
        {
            return;
        }
        if ((at - _held.End) * 20 <= MERGE_GAP_MS)
        {
            // `_quiet` starts at the held phrase's end, so the silence between is everything in it before the piece.
            _joining = [.. JsSlice(_quiet, 0, at - _quietFrom).Select(q => q.Frame)];
        }
        else
        {
            Release();
        }
    }

    // The piece is at the cap: end it at the quietest frame boundary in the last SPLIT_WINDOW_FRAMES (each level smoothed over its
    // neighbours, the later one on a tie), and start the next piece with the frames after the cut.
    private void Split()
    {
        var cut = _chunks.Count;
        var quietest = double.PositiveInfinity;
        for (var i = Math.Max(1, _chunks.Count - SPLIT_WINDOW_FRAMES); i < _chunks.Count; i++)
        {
            var around = JsSlice(_levels, Math.Max(0, i - 2), i + 3);
            var sum = 0.0;
            foreach (var x in around)
            {
                sum += x;
            }
            var smoothed = sum / around.Count;
            if (smoothed <= quietest)
            {
                quietest = smoothed;
                cut = i;
            }
        }
        var rest = JsSlice(_chunks, cut);
        var restLevels = JsSlice(_levels, cut);
        var at = _start + cut;
        _chunks = JsSlice(_chunks, 0, cut);
        Finish(at);
        Begin(at, rest);
        _levels = restLevels;
    }

    // The level of a frame after a first-order high-pass, rounded to 32 bits as the phone's does.
    private double LevelOf(float[] frame)
    {
        var sum = 0.0;
        foreach (var x in frame)
        {
            var y = _previous is null ? x : (float)((double)x - (float)(HIGH_PASS * _previous.Value));
            _previous = x;
            sum += (double)y * y;
        }
        return Math.Sqrt(sum / FRAME_SAMPLES);
    }

    private void FrameIn(float[] frame)
    {
        var level = LevelOf(frame);
        var index = _framesSeen;
        _framesSeen++;
        var floor = _room.Add(level);
        var startLine = floor * ROLL_START;
        var stopLine = floor * ROLL_STOP;

        if (!_inPhrase)
        {
            FrameOutside(frame, level, index, startLine);
            return;
        }

        _chunks.Add(frame);
        _levels.Add(level);
        _silentRun = level < stopLine ? _silentRun + 1 : 0;
        if (_silentRun >= TRAILING_SILENCE_FRAMES)
        {
            Finish(_framesSeen);
            _inPhrase = false;
        }
        else if (_chunks.Count * FRAME_SAMPLES >= MAX_PHRASE_SAMPLES)
        {
            Split();
        }
        else if (_held is not null && _joining is not null
            && (_framesSeen - SPLIT_WINDOW_FRAMES - _held.Start) * FRAME_SAMPLES > MAX_PHRASE_SAMPLES)
        {
            // This piece ends at the current frame at the earliest, or up to SPLIT_WINDOW_FRAMES before it when the cap cuts it:
            // however it ends, the two can no longer fit the cap.
            Release();
        }
    }

    private void FrameOutside(float[] frame, double level, int index, double startLine)
    {
        _quiet.Add(new QuietFrame(frame, level));
        if (level > startLine)
        {
            _loudRun++;
            if (_loudRun >= START_FRAMES)
            {
                _inPhrase = true;
                var from = index + 1 - _loudRun - _preroll;
                _silentRun = 0;
                _loudRun = 0;
                _preroll = 0;
                var lead = JsSlice(_quiet, from - _quietFrom);
                Begin(from, [.. lead.Select(q => q.Frame)]);
                _levels = [.. lead.Select(q => q.Level)];
                _quiet = [];
                _quietFrom = _framesSeen;
                return;
            }
        }
        else
        {
            _preroll = Math.Min(PREROLL_FRAMES, _preroll + _loudRun + 1);
            _loudRun = 0;
        }
        // Let the held phrase go once no phrase that starts from here on can join it.
        if (_held is not null && (_framesSeen - _held.End - START_REACH_FRAMES) * 20 > MERGE_GAP_MS)
        {
            Release();
        }
        // Keep the pre-roll, and everything since the held phrase ended while it may still be joined.
        var keepFrom = _held is not null ? _held.End : _framesSeen - START_REACH_FRAMES;
        var drop = Math.Min(_quiet.Count, Math.Max(0, keepFrom - _quietFrom));
        if (drop > 0)
        {
            _quiet = JsSlice(_quiet, drop);
            _quietFrom += drop;
        }
    }

    // Array.prototype.slice: a negative index counts from the end, and both ends are clamped.
    private static List<T> JsSlice<T>(List<T> list, int start, int? end = null)
    {
        var from = start < 0 ? Math.Max(list.Count + start, 0) : Math.Min(start, list.Count);
        var endAt = end ?? list.Count;
        var to = endAt < 0 ? Math.Max(list.Count + endAt, 0) : Math.Min(endAt, list.Count);
        return from >= to ? [] : list.GetRange(from, to - from);
    }
}
