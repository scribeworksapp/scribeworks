namespace ScribeWorks.WebApi.Features.Setup;

public interface IAdminSetup
{
    Task<AdminSetupView> GetAsync(CancellationToken cancellationToken);
}
