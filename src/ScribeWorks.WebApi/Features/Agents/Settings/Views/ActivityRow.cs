namespace ScribeWorks.WebApi.Features.Agents.Settings.Views;

// One agent call in the person's own log. OnLabel names the target and never holds transcript text; RecordingUrl is null when
// the call had no recording to link to.
public sealed record ActivityRow(
    Guid Id,
    string WhenLabel,
    string AgentName,
    string Tool,
    string OnLabel,
    ActivityResult Result,
    string ResultLabel,
    string? RecordingUrl);
