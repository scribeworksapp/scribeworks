// A stub carries a plain note saying what replaces it, and an example endpoint URL.
#pragma warning disable S1135, S1075
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.SummaryTemplates.Contracts;

namespace ScribeWorks.WebApi.Features.SummaryTemplates.Stubs;

// TODO: replace with the real service, which runs the template through the summary engine on the chosen recording and saves nothing.
[RegisterPerRequest(For = typeof(ISummaryTryService))]
public sealed class StubSummaryTryService : ISummaryTryService
{
    public Task<TryTemplateResponse> TryAsync(TryTemplateRequest request) => Task.FromResult(new TryTemplateResponse(
        [
            new TrySectionView("Their problems",
            [
                new TryItemView("The setup email went to spam, so they never got the server address.", null, false, 221000, "03:41"),
                new TryItemView("The QR code didn't open the app on their Android phone.", null, false, 552000, "09:12"),
            ]),
            new TrySectionView("What we promised", [new TryItemView("Send the address by text today.", "Sam", false, 750000, "12:30")]),
        ],
        "Took 6.2 s",
        "2 parts"));
}
