namespace ScribeWorks.WebApi.Features.Agents.OAuth;

// The two scopes an agent can hold (D13): reading the person's recordings, transcripts, summaries and vocabulary, and
// renaming recordings and speakers and editing the person's own vocabulary.
public static class OAuthScopes
{
    public const string READ = "read";

    public const string RENAME = "rename";

    // What a request that names no known scope asks for.
    public const string ALL = "read rename";
}
