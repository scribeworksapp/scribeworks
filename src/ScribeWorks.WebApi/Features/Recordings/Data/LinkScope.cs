namespace ScribeWorks.WebApi.Features.Recordings.Data;

// Who besides the named people can open a recording: nobody (People) or anyone signed in to this server (Server).
#pragma warning disable S1135
// TODO: replace the placeholder; the sharing data model owns this type and its column.
#pragma warning restore S1135
public enum LinkScope
{
    People,
    Server,
}
