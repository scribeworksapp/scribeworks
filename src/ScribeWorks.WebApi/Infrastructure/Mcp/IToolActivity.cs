using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Infrastructure.Mcp;

// What the tool call in progress acted on, for the activity row the call filter writes when the tool returns. A tool sets it
// once it knows: a recording's title, "<query>" · N found, <title> · 13:30–15:30, or <old> → <new>. Never transcript text.
public interface IToolActivity
{
    Guid? RecordingId { get; }

    string Label { get; }

    void Target(Guid? recordingId, string label);
}

[RegisterPerRequest(For = typeof(IToolActivity))]
public sealed class ToolActivity : IToolActivity
{
    public Guid? RecordingId { get; private set; }

    public string Label { get; private set; } = "";

    public void Target(Guid? recordingId, string label)
    {
        RecordingId = recordingId;
        Label = label;
    }
}
