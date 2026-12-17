namespace ScribeWorks.AppCompat.Api;

// "VoiceProfilePage.state": a reply property a release reads safely when the server adds a value (K10).
public sealed record OpenValueEntry(string Schema, string Property)
{
    public override string ToString() => $"{Schema}.{Property}";
}
