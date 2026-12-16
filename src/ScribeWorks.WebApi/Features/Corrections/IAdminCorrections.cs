using ScribeWorks.WebApi.Features.Corrections.Contracts;

namespace ScribeWorks.WebApi.Features.Corrections;

// The admin's Corrections page: figures over the last days, and the server switch.
public interface IAdminCorrections
{
    Task<CorrectionsPageView> GetAsync(int days);

    Task<CorrectionsPageView> SetEnabledAsync(bool enabled);
}
