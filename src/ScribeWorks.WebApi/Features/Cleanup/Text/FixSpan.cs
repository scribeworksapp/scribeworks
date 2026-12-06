namespace ScribeWorks.WebApi.Features.Cleanup.Text;

// A vocabulary fix in the clean text: [Start, End) are character offsets into the clean text, HeardAs is the raw form it replaced.
public sealed record FixSpan(int Start, int End, string HeardAs);
