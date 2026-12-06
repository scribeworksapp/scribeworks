using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup.Contracts;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Cleanup;

#pragma warning disable S1135 // The TODO marks temporary behaviour, as the brief asks.
// TODO: replaced by the real views, which build every field from the stored rows. This one only picks the golden of
// src/contracts/cleanup/ that fits the stored state (it reads the person's own default mode and open-in setting, whether a model is
// set up and the row's state). A ready row with a kept-raw count shows the kept-raw golden, and one with RerunRequested the
// vocabulary-changed golden; the real views work those out from the segments and from forms added since the run.
#pragma warning restore S1135
[RegisterPerRequest(For = typeof(ICleanupViews))]
public sealed class StubCleanupViews(AppDbContext db, ICurrentUser currentUser, ILlmSettings settings) : ICleanupViews
{
    public async Task<CleanupView> ViewAsync(Guid recordingId)
    {
        var person = await db.Users.AsNoTracking()
            .Where(u => u.Id == currentUser.Id)
            .Select(u => new { u.CleanupAuto, u.CleanupDefaultMode, u.CleanupOpenIn, u.IsAdmin })
            .SingleAsync();
        var row = await db.CleanTranscripts.AsNoTracking().SingleOrDefaultAsync(t => t.RecordingId == recordingId);
        var hasModel = (await settings.GetAsync(CancellationToken.None)).Endpoint != null;

        var view = Pick(row, hasModel, person.CleanupAuto, person.IsAdmin);
        var defaultMode = CleanupNames.Id(person.CleanupDefaultMode);
        return view with
        {
            Mode = row?.Mode is { } mode && view.Segments != null ? CleanupNames.Id(mode) : view.Mode,
            DefaultMode = defaultMode,
            OpenIn = CleanupNames.Id(person.CleanupOpenIn),
            Modes = [.. view.Modes.Select(m => m with { IsDefault = m.Id == defaultMode })],
        };
    }

    public async Task<ChangesView?> ChangesAsync(Guid recordingId)
        => (await ViewAsync(recordingId)).Segments == null ? null : Changes;

    public async Task<IReadOnlyDictionary<int, string>?> CleanTextAsync(Guid recordingId)
        => (await ViewAsync(recordingId)).Segments?.ToDictionary(s => s.Index, s => s.Text);

    private static CleanupView Pick(CleanTranscript? row, bool hasModel, bool auto, bool isAdmin)
    {
        if (row == null)
        {
            if (!hasModel)
            {
                return NotSetUp(isAdmin);
            }

            return auto ? None : Off;
        }

        return row.State switch
        {
            CleanTranscriptState.Queued => Queued,
            CleanTranscriptState.Running => Running,
            CleanTranscriptState.Failed => Failed,
            CleanTranscriptState.Partial => Partial,
            _ when row.KeptRawCount > 0 => KeptRaw,
            _ when row.RerunRequested => VocabularyChanged,
            _ => Ready,
        };
    }

    private static readonly CleanupModeView[] ModeMenu =
    [
        new("verbatim", "Verbatim", "Every word kept. Fixes punctuation, casing and vocabulary words.", false),
        new("light", "Light", "Also removes fillers (um, uh, you know), repeats and false starts. Adds paragraphs.", true),
        new("polished", "Polished", "Also smooths broken sentences and grammar. Never adds facts or changes what was said.", false),
    ];

    private static readonly CleanupCardView Card = new("Light", "25 Nov 11:52", "qwen2.5:14b", "1,204 words removed · 63 rewrites", "58 fixes, 5 words: Halyard, MinIO, Postgres, Priya, S3", "none");

    private static readonly CleanupBannerView Waiting = new("running", "Waiting to clean up", "Showing the raw text until it's done. About a minute.", null);

    private static CleanSegmentView[] Segments(bool keptRaw) =>
    [
        new(0, 12000, "00:12", "We deploy it with kubectl on the Halyard cluster.", true, false,
            [new(18, 25, "cube control", "kubectl", "Your vocabulary"), new(33, 40, "halyard", "Halyard", "Server vocabulary")]),
        new(1, 19500, "00:19", "Priya moved the backups to MinIO.", false, false,
            [new(0, 5, "pre ya", "Priya", "Your vocabulary"), new(27, 32, "mini o", "MinIO", "Your vocabulary")]),
        new(2, 27000, "00:27", "Then we looked at the numbers again.", true, keptRaw, []),
    ];

    private static CleanupView Of(string state, string pill, CleanupBannerView? banner = null, CleanupProgressView? progress = null, CleanupCardView? card = null, FailedPartView[]? failed = null, CleanSegmentView[]? segments = null)
        => new(state, null, "light", "clean", pill, progress, banner, card, failed ?? [], ModeMenu, segments);

    private static readonly CleanupActionView CleanUp = new("cleanUp", "Clean up · Light", null);

    private static readonly CleanupView None = Of(CleanupStates.None, "Not cleaned up",
        new("off", "Not cleaned up", "This recording was uploaded before clean-up was on.", CleanUp));

    private static readonly CleanupView Off = Of(CleanupStates.Off, "Clean-up off",
        new("off", "Not cleaned up", "Clean-up of new recordings is off in your settings.", CleanUp));

    private static CleanupView NotSetUp(bool isAdmin) => Of(CleanupStates.NotSetUp, "Not set up",
        new("notSetUp", "Clean-up isn't set up", "An admin needs to add an AI model. Your vocabulary still helps the phone transcribe.",
            isAdmin ? new CleanupActionView("setUp", "Set up an AI model", null) : null));

    private static readonly CleanupView Queued = Of(CleanupStates.Queued, "Waiting to clean up", Waiting);

    private static readonly CleanupView Running = Of(CleanupStates.Running, "Cleaning up 40%",
        new("running", "Cleaning up · part 2 of 5", "Showing the raw text until it's done. About a minute.", null),
        new(2, 5, 40, "part 2 of 5"));

    private static readonly CleanupView Ready = Of(CleanupStates.Ready, "Cleaned · Light", card: Card, segments: Segments(false)) with { Mode = "light" };

    private static readonly CleanupView KeptRaw = Of(CleanupStates.Ready, "Cleaned · Light",
        new("keptRaw", "3 lines kept as heard", "The model changed too much of them, so they show raw. See them in Changes.", null),
        card: Card with { KeptRawLabel = "3 lines" }, segments: Segments(true)) with { Mode = "light" };

    private static readonly CleanupView VocabularyChanged = Of(CleanupStates.Ready, "Cleaned · Light",
        new("vocabularyChanged", "A new word could apply here", "kubectl: the raw text has \"cube control\" twice.", new CleanupActionView("cleanUpAgain", "Clean up again", null)),
        card: Card, segments: Segments(false)) with { Mode = "light" };

    private static readonly CleanupView Partial = Of(CleanupStates.Partial, "Cleaned 4 of 5 parts",
        new("partFailed", "Cleaned 4 of 5 parts", "31:10–38:45 failed and shows raw.", new CleanupActionView("retryPart", "Retry part", 4)),
        card: Card, failed: [new(4, "31:10", "38:45")], segments: Segments(true)) with { Mode = "light" };

    private static readonly CleanupView Failed = Of(CleanupStates.Failed, "Clean-up failed",
        new("failed", "Clean-up failed", "The AI model didn't answer within 2 minutes. Tried 3 times.", new CleanupActionView("retry", "Retry", null)));

    private static readonly ChangesView Changes = new(
        [
            new(0, "00:12", [new("We", "same", null), new("um", "removed", null), new("deploy", "same", null), new("it", "same", null), new("with", "same", null), new("cube control", "removed", null), new("kubectl", "vocab", "cube control"), new("on", "same", null), new("the", "same", null), new("Halyard", "vocab", "halyard"), new("cluster.", "same", null)]),
            new(1, "00:19", [new("Priya", "vocab", "pre ya"), new("moved", "same", null), new("the", "same", null), new("backups", "same", null), new("to", "same", null), new("MinIO.", "vocab", "mini o")]),
            new(2, "00:27", [new("Then", "same", null), new("we", "same", null), new("looked", "added", null), new("at", "same", null), new("the", "same", null), new("numbers", "same", null), new("again.", "same", null)]),
        ],
        [new("same", "Unchanged"), new("removed", "Removed"), new("added", "Added or reworded"), new("vocab", "Fixed by your vocabulary")]);
}
