using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Tests.Ai.Kit;

namespace ScribeWorks.WebApi.Tests.Ai.Data;

[TestFixture]
public class ProviderHealthTests : AiApiFixture
{
    private IProviderHealth Health => Factory.Services.GetRequiredService<IProviderHealth>();

    [Test]
    public async Task Report_WhenStatusChanges_ShouldSetStatusSince()
    {
        var provider = await Ai.ProviderAsync();
        var first = provider.StatusSince;
        Clock.Advance(TimeSpan.FromMinutes(5));

        await Health.ReportAsync(provider.Id, ProviderStatus.Unreachable, CancellationToken.None);

        var read = (await Ai.ReadProviderAsync(provider.Id))!;
        read.Status.ShouldBe(ProviderStatus.Unreachable);
        read.StatusSince.ShouldBe(first + TimeSpan.FromMinutes(5));
    }

    [Test]
    public async Task Report_WhenSameStatus_ShouldKeepStatusSince()
    {
        var provider = await Ai.ProviderAsync();
        var first = provider.StatusSince;
        Clock.Advance(TimeSpan.FromMinutes(5));

        await Health.ReportAsync(provider.Id, ProviderStatus.Working, CancellationToken.None);

        var read = (await Ai.ReadProviderAsync(provider.Id))!;
        read.StatusSince.ShouldBe(first);
        read.CheckedAt.ShouldBe(first + TimeSpan.FromMinutes(5));
    }
}
