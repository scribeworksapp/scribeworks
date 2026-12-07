using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;

namespace ScribeWorks.WebApi.Tests.Webhooks.Delivery;

[TestFixture]
public class EventCatalogueTests
{
    [Test]
    public void Catalogue_WhenListed_ShouldOfferAllSixEvents()
    {
        var all = new EventCatalogue().All;

        all.Select(e => e.Type).ShouldBe(EventTypes.All);
        all.Where(e => e.Available).Select(e => e.Type)
            .ShouldBe(EventTypes.All);
        all.Where(e => !e.Available).ShouldBeEmpty();
        all.Where(e => e.Available).ShouldAllBe(e => e.OffLabel == null && e.OffHint == null);
        all.ShouldAllBe(e => e.Description.Length > 0);
    }
}
