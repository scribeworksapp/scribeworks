namespace ScribeWorks.AppCompat.Api;

// Builds that went out with the same phone document and the same open-values list are compared once.
// Document is the git blob id of src/contracts/openapi-phone.json, or null for the baseline.
public sealed class DocumentGroup(string? document, string? openValues)
{
    private readonly List<string> _versions = [];

    public string? Document => document;

    public string? OpenValues => openValues;

    public IReadOnlyList<string> Versions => _versions;

    public bool IsBaseline => document == null;

    // A group is a distinct pair of blob ids, not the builds in it.
    public (string?, string?) Key => (document, openValues);

    public void Add(string version) => _versions.Add(version);
}
