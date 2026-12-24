namespace ScribeWorks.AppCompat.Journeys;

// One distinct journey file, and every build that shares it.
public sealed record JourneyFile(string Path, string Sha256, IReadOnlyList<string> Builds)
{
    public string Short => Sha256[..8];

    public string BuildList => string.Join(", ", Builds);
}
