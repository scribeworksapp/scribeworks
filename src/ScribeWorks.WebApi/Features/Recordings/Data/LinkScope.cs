namespace ScribeWorks.WebApi.Features.Recordings.Data;

// Who a recording's link opens for besides the people it was shared with: nobody extra (People) or anyone signed in to this server (Server).
public enum LinkScope
{
    People,
    Server,
}
