namespace ScribeWorks.WebApi.Features.Live;

// Who may connect to LiveHub: any signed-in person who is not rejected, so a pending person can wait for their approval.
// Signed out is 401 at negotiate and rejected 403 rejected (NotRejectedRequirement). AuthSetup registers it.
public static class LiveHubPolicy
{
    public const string NAME = "LiveHub";
}
