namespace ScribeWorks.WebApi.Features.Agents.Settings;

// The one row of server-wide settings (Id = 1). The migration seeds it with agents on.
public class ServerSettings
{
    public const int ROW_ID = 1;

    public int Id { get; set; }

    public bool AgentsEnabled { get; set; }
}
