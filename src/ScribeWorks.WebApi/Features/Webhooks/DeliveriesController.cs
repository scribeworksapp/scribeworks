using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Webhooks;

// A webhook's delivery log (H4): a page of deliveries, one delivery, and sending one again.
[Route("api/webhooks/{id}/deliveries")]
public class DeliveriesController(IDeliveryLog log, IRedelivery redelivery) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<DeliveriesPageView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<DeliveriesPageView> List(string id, string? filter, string? @event, Guid? recording, string? after)
        => log.PageAsync(id, filter, @event, recording, after);

    [HttpGet("{deliveryId}")]
    [ProducesResponseType<DeliveryDetailView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<DeliveryDetailView> Get(string id, string deliveryId) => log.DetailAsync(id, deliveryId);

    [HttpPost("{deliveryId}/redeliver")]
    [ProducesResponseType<DeliveryDetailView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<DeliveryDetailView> Redeliver(string id, string deliveryId, CancellationToken ct) => redelivery.SendAsync(id, deliveryId, ct);
}
