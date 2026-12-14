using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Corrections.Contracts;

namespace ScribeWorks.WebApi.Features.Corrections;

// The stand-in until the real figures land: the page in its final shape, filled with the figures of the design's W13.
[RegisterPerRequest(For = typeof(IAdminCorrections))]
public class AdminCorrections : IAdminCorrections
{
    public Task<CorrectionsPageView> GetAsync(int days) => Task.FromResult(Page(true));

    public Task<CorrectionsPageView> SetEnabledAsync(bool enabled) => Task.FromResult(Page(enabled));

    private static CorrectionsPageView Page(bool enabled)
    {
#pragma warning disable S1135
        // TODO: count the corrections of the people who have joined, over the days asked, and store the switch.
#pragma warning restore S1135
        if (!enabled)
        {
            // D30: while the switch is off every figure is empty.
            return new CorrectionsPageView(false, "Off since 13 Dec 2026", 0, 11, new CorrectionTotalsView(0, 0, 0, 0, 0, "0%", "0%", "0%", "0%"), [], 0, [], [], []);
        }

        return new CorrectionsPageView(
            true,
            null,
            4,
            11,
            new CorrectionTotalsView(318, 214, 31, 52, 21, "67% of 318 corrections", "10%", "16%, not counted as mistakes", "7%, left out of training"),
            [
                new CorrectedWordView("kubectl", [new HeardAsView("cube control", 14), new HeardAsView("cube cuttle", 5), new HeardAsView("queue control", 3)], 22, 9, false),
                new CorrectedWordView("Postgres", [new HeardAsView("post grass", 9), new HeardAsView("post gray", 4)], 13, 7, true),
            ],
            48,
            [new CorrectionsByModelView("whisper-small", 118, 33_500, 3.5), new CorrectionsByModelView("Parakeet TDT 0.6B", 96, 61_400, 1.6)],
            [new CorrectionsByLanguageView("English", 186, 80_700, 2.3), new CorrectionsByLanguageView("Thai", 28, 14_200, 2.0)],
            [new CorrectedRecordingView("Dev Patel", "11 Dec 2026, 14:30", "58:02", "whisper-small", 41)]);
    }
}
