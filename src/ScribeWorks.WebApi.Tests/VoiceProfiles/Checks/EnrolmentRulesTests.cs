using ScribeWorks.WebApi.Features.VoiceProfiles;
using ScribeWorks.WebApi.Features.VoiceProfiles.Enrolment;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Checks;

// The pure part of the part checks: the order of the rules and the measurements. No engine, so these run everywhere.
[TestFixture]
public class EnrolmentRulesTests
{
    private const int FINE_SPEECH_MS = 9400;
    private const double FINE_LEVEL = -20;
    private const double FINE_SNR = 20;

    [Test]
    public void Reason_WhenClipped_ShouldBeClipped()
    {
        EnrolmentRules.Reason(FINE_SPEECH_MS, FINE_LEVEL, 0.2, FINE_SNR, false).ShouldBe(ChunkReasons.CLIPPED);
    }

    [Test]
    public void Reason_WhenTooLoud_ShouldBeTooLoud()
    {
        EnrolmentRules.Reason(FINE_SPEECH_MS, -3, 0, FINE_SNR, false).ShouldBe(ChunkReasons.TOO_LOUD);
    }

    [Test]
    public void Reason_WhenTooQuiet_ShouldBeTooQuiet()
    {
        EnrolmentRules.Reason(FINE_SPEECH_MS, -45, 0, FINE_SNR, false).ShouldBe(ChunkReasons.TOO_QUIET);
    }

    [Test]
    public void Reason_WhenNoisy_ShouldBeTooNoisy()
    {
        EnrolmentRules.Reason(FINE_SPEECH_MS, FINE_LEVEL, 0, 5, false).ShouldBe(ChunkReasons.TOO_NOISY);
    }

    [Test]
    public void Reason_WhenAnotherVoice_ShouldBeAnotherVoice()
    {
        EnrolmentRules.Reason(FINE_SPEECH_MS, FINE_LEVEL, 0, FINE_SNR, true).ShouldBe(ChunkReasons.ANOTHER_VOICE);
    }

    [Test]
    public void Reason_WhenUnder6s_ShouldBeTooShort()
    {
        EnrolmentRules.Reason(5999, FINE_LEVEL, 0, FINE_SNR, false).ShouldBe(ChunkReasons.TOO_SHORT);
    }

    [Test]
    public void Reason_WhenFine_ShouldBeNull()
    {
        EnrolmentRules.Reason(FINE_SPEECH_MS, FINE_LEVEL, 0, FINE_SNR, false).ShouldBeNull();
        EnrolmentRules.Reason(EnrolmentRules.MIN_PART_SPEECH_MS, FINE_LEVEL, 0.1, FINE_SNR, false).ShouldBeNull();
    }

    [Test]
    public void Reason_WhenSeveralFail_ShouldTakeTheFirstInOrder()
    {
        EnrolmentRules.Reason(1000, 0, 5, 1, true).ShouldBe(ChunkReasons.CLIPPED);
        EnrolmentRules.Reason(1000, 0, 0, 1, true).ShouldBe(ChunkReasons.TOO_LOUD);
        EnrolmentRules.Reason(1000, -60, 0, 1, true).ShouldBe(ChunkReasons.TOO_QUIET);
        EnrolmentRules.Reason(1000, FINE_LEVEL, 0, 1, true).ShouldBe(ChunkReasons.TOO_NOISY);
        EnrolmentRules.Reason(1000, FINE_LEVEL, 0, FINE_SNR, true).ShouldBe(ChunkReasons.ANOTHER_VOICE);
        EnrolmentRules.Reason(1000, FINE_LEVEL, 0, FINE_SNR, false).ShouldBe(ChunkReasons.TOO_SHORT);
    }

    [Test]
    public void Level_OfDigitalSilence_ShouldBeTheFloor()
    {
        var silence = new float[16000];

        EnrolmentRules.Level(silence, []).ShouldBe(EnrolmentRules.LEVEL_FLOOR_DBFS);
        EnrolmentRules.Level(silence, [(0, 500)]).ShouldBe(EnrolmentRules.LEVEL_FLOOR_DBFS);
    }

    [Test]
    public void Level_OfSpeechStretches_ShouldIgnoreThePauses()
    {
        // 0.5 s at 0.1 amplitude (-20 dBFS) then 0.5 s of silence.
        var samples = Enumerable.Range(0, 16000).Select(i => i < 8000 ? 0.1f : 0f).ToArray();

        EnrolmentRules.Level(samples, [(0, 500)]).ShouldBe(-20, 0.01);
        EnrolmentRules.Level(samples, []).ShouldBe(-23.01, 0.01);
    }

    [Test]
    public void Snr_WithNoPauses_ShouldBe60()
    {
        var samples = Enumerable.Repeat(0.1f, 16000).ToArray();

        EnrolmentRules.Snr(samples, [(0, 1000)]).ShouldBe(EnrolmentRules.SNR_CEILING_DB);
    }

    [Test]
    public void Snr_OfSpeechOverBackground_ShouldBeTheRatioInDb()
    {
        // A 1 kHz tone: speech at 0.1, background at 0.01, so 20 dB.
        var samples = Enumerable.Range(0, 16000).Select(i => (float)((i < 8000 ? 0.1 : 0.01) * Math.Sin(2 * Math.PI * 1000 * i / 16000))).ToArray();

        EnrolmentRules.Snr(samples, [(0, 500)]).ShouldBe(20, 0.1);
    }

    [Test]
    public void Snr_WhenTheBackgroundIsHumBelowTheSpeechBand_ShouldNotCountIt()
    {
        // A 1 kHz tone at 0.1 over 50 Hz hum at 0.1 everywhere: the hum alone would make it 3 dB.
        var samples = Enumerable.Range(0, 16000)
            .Select(i => (float)((i < 8000 ? 0.1 * Math.Sin(2 * Math.PI * 1000 * i / 16000) : 0) + 0.1 * Math.Sin(2 * Math.PI * 50 * i / 16000)))
            .ToArray();

        EnrolmentRules.Snr(samples, [(0, 500)]).ShouldBeGreaterThan(EnrolmentRules.MIN_SNR_DB);
    }

    [Test]
    public void ClippedPct_ShouldCountSamplesAtTheClipLevel()
    {
        float[] samples = [1f, -1f, 0.5f, 0.999f, 0f, 0.2f, 0.1f, 0.3f, 0.4f, 0.0f];

        EnrolmentRules.ClippedPct(samples).ShouldBe(30, 0.001);
    }

    [Test]
    public void Merge_ShouldJoinOverlappingStretches()
    {
        var merged = EnrolmentRules.Merge([(500, 900), (0, 600), (1000, 1200)]);

        merged.ShouldBe([(0, 900), (1000, 1200)]);
        EnrolmentRules.Milliseconds(merged).ShouldBe(1100);
    }
}
