using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Webhooks.Data;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// Writes the JSON a receiver gets (contract H6).
public interface IPayloadBuilder
{
    Task<string> BuildAsync(RecordingEvent e, Webhook webhook);

    string Sample(string type, bool includeText);

    string Test(string type, Webhook webhook);
}
