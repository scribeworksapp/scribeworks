using ScribeWorks.WebApi.Features.CleanupSettings.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.CleanupSettings;

// The real checks on a settings write, kept when wave 1 replaces the stub.
public static class CleanupSettingsGuards
{
    private static readonly string[] OpenIns = ["clean", "raw"];
    private static readonly string[] Modes = ["verbatim", "light", "polished"];

    public static UpdateCleanupSettingsRequest Check(UpdateCleanupSettingsRequest? request)
    {
        if (request == null)
        {
            throw new BadRequestException("Send the settings to change.");
        }
        if (request.OpenIn != null && !OpenIns.Contains(request.OpenIn))
        {
            throw new BadRequestException("Choose Clean or Raw.", "openIn");
        }
        if (request.DefaultMode != null && !Modes.Contains(request.DefaultMode))
        {
            throw new BadRequestException("Choose Verbatim, Light or Polished.", "defaultMode");
        }
        return request;
    }
}
