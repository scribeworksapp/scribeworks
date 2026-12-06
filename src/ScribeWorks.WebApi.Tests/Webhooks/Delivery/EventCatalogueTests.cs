using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;

namespace ScribeWorks.WebApi.Tests.Webhooks.Delivery;

[TestFixture]
public class EventCatalogueTests
{
    [Test]
    public void Catalogue_WhenListed_ShouldGreyOutTheLaterEvents()
    {
        var all = new EventCatalogue().All;

        all.Select(e => e.Type).ShouldBe(EventTypes.All);
        all.Where(e => e.Available).Select(e => e.Type)
            .ShouldBe([EventTypes.RECORDING_UPLOADED, EventTypes.TRANSCRIPT_READY, EventTypes.RECORDING_DELETED]);
        foreach (var later in all.Where(e => !e.Available))
        {
            later.OffLabel.ShouldBe("Not on this server yet");
            later.OffHint.ShouldNotBeNullOrWhiteSpace();
        }
        all.Where(e => !e.Available).Select(e => e.Type)
            .ShouldBe([EventTypes.CLEANUP_READY, EventTypes.SUMMARY_READY, EventTypes.SPEAKERS_NAMED]);
        all.Where(e => e.Available).ShouldAllBe(e => e.OffLabel == null && e.OffHint == null);
        all.ShouldAllBe(e => e.Description.Length > 0);
    }
}
