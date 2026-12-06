namespace ScribeWorks.WebApi.Features.Cleanup.Text;

// One word (or one character, for text written without spaces) of a Changes view. Same and Added tokens carry the clean
// text's spelling, Removed tokens the raw text's. A Vocab token is the clean text a vocabulary fix wrote, and HeardAs is
// the form it replaced; HeardAs is null for every other kind.
public sealed record DiffToken(string Text, DiffKind Kind, string? HeardAs = null);
