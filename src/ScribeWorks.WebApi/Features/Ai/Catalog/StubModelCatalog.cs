using System.Text.Json;
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Ai.Contracts;

namespace ScribeWorks.WebApi.Features.Ai.Catalog;

#pragma warning disable S1135
// TODO: replace with the real catalogue: list the models of every live provider, filtered and sorted by the query, and refresh a
// provider's list from the provider. Today the list is the golden picker and a refresh does nothing.
#pragma warning restore S1135
[RegisterPerRequest(For = typeof(IModelCatalog))]
public class StubModelCatalog : IModelCatalog
{
    private static readonly PickerView PICKER = JsonSerializer.Deserialize<PickerView>(PICKER_JSON, JsonSerializerOptions.Web)!;

    public Task<PickerView> ListAsync(PickerQuery query) => Task.FromResult(PICKER);

    public Task RefreshAsync(Guid providerId, CancellationToken cancellationToken) => Task.CompletedTask;

    private const string PICKER_JSON = """
{
  "title": "Model for Summary",
  "currentLabel": "Now: uses the default (Claude Haiku 5.5)",
  "counts": {
    "all": 324,
    "local": 6,
    "cloud": 318
  },
  "groups": [
    {
      "title": "On your servers",
      "rows": [
        {
          "ref": {
            "providerId": "7c2e3f1b-5d6a-4b8f-8e32-1a4b9d6c8f22",
            "modelId": "qwen3:14b"
          },
          "name": "qwen3:14b",
          "slug": "qwen3:14b",
          "provider": "Office GPU",
          "where": "local",
          "contextLabel": "41k",
          "splits": false,
          "inLabel": "Free",
          "outLabel": "Free",
          "perHourLabel": "free"
        },
        {
          "ref": {
            "providerId": "7c2e3f1b-5d6a-4b8f-8e32-1a4b9d6c8f22",
            "modelId": "qwen3:8b"
          },
          "name": "qwen3:8b",
          "slug": "qwen3:8b",
          "provider": "Office GPU",
          "where": "local",
          "contextLabel": "8k",
          "splits": true,
          "inLabel": "Free",
          "outLabel": "Free",
          "perHourLabel": "free"
        }
      ]
    },
    {
      "title": "OpenRouter · only hosts that don't keep the text",
      "rows": [
        {
          "ref": {
            "providerId": "6b1d2e0a-4c5f-4a7e-9d21-0f3a8c5b7e11",
            "modelId": "mistralai/mistral-small-3.2"
          },
          "name": "Mistral Small 3.2",
          "slug": "mistralai/mistral-small-3.2",
          "provider": "OpenRouter",
          "where": "cloud",
          "contextLabel": "128k",
          "splits": false,
          "inLabel": "$0.075",
          "outLabel": "$0.20",
          "perHourLabel": "$0.001"
        },
        {
          "ref": {
            "providerId": "6b1d2e0a-4c5f-4a7e-9d21-0f3a8c5b7e11",
            "modelId": "anthropic/claude-haiku-5.5"
          },
          "name": "Claude Haiku 5.5",
          "slug": "anthropic/claude-haiku-5.5",
          "provider": "OpenRouter",
          "where": "cloud",
          "contextLabel": "200k",
          "splits": false,
          "inLabel": "$1.00",
          "outLabel": "$5.00",
          "perHourLabel": "$0.016"
        }
      ]
    }
  ],
  "showingLabel": "Showing 9 of 324 · 41 hidden because their hosts keep the text",
  "hiddenCount": 41,
  "hiddenReason": "Their hosts keep the text. Turn off \"only use hosts that don't keep the text\" to see them."
}
""";
}
