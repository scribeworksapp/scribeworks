using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Labels;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Ai.Providers;

// Check key (W8): GET /key on OpenRouter says whether the key works and how much of its limit is left. A provider that is
// checked by id also gets the answer on its row, through IProviderHealth for the status. The key and OpenRouter's reply are
// never logged or sent back: only the labels made here.
public interface IOpenRouterKeyCheck
{
    // The key as the admin typed it or as stored for providerId. Throws 400 key_refused when OpenRouter turns it down.
    Task<KeyCheckView> CheckAsync(KeyCheckRequest request, CancellationToken cancellationToken);

    // The same call for a key in hand. Null when OpenRouter turns it down.
    Task<KeyCheckView?> TryAsync(string apiKey, CancellationToken cancellationToken);
}

[RegisterPerRequest(For = typeof(IOpenRouterKeyCheck))]
public sealed class OpenRouterKeyCheck(IHttpClientFactory clients, IProviderStore store, IProviderHealth health, AppDbContext db) : IOpenRouterKeyCheck
{
    private const string KEY_URL = ProviderUrls.OPENROUTER_BASE + "/key";

    private const int TIMEOUT_SECONDS = 15;

    public async Task<KeyCheckView> CheckAsync(KeyCheckRequest request, CancellationToken cancellationToken)
    {
        var provider = request.ProviderId is { } id
            ? await store.GetAsync(id, cancellationToken) ?? throw new NotFoundException("not_found")
            : null;
        var key = string.IsNullOrWhiteSpace(request.ApiKey) ? provider?.ApiKey : request.ApiKey.Trim();
        if (string.IsNullOrEmpty(key))
        {
            throw new BadRequestException("key_refused", "apiKey");
        }

        var view = await TryAsync(key, cancellationToken);
        if (provider != null)
        {
            await RecordAsync(provider.Id, view, cancellationToken);
        }
        return view ?? throw new BadRequestException("key_refused", "apiKey");
    }

    public async Task<KeyCheckView?> TryAsync(string apiKey, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, KEY_URL);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", apiKey);
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        limit.CancelAfter(TimeSpan.FromSeconds(TIMEOUT_SECONDS));
        JsonNode? body;
        try
        {
            using var http = clients.CreateClient(LlmClientSetup.HTTP_CLIENT_NAME);
            using var response = await http.SendAsync(request, limit.Token);
            if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
            {
                return null;
            }
            if (!response.IsSuccessStatusCode)
            {
                throw new BadRequestException("unreachable", "apiKey");
            }
            body = await response.Content.ReadFromJsonAsync<JsonNode>(limit.Token);
        }
        catch (Exception exception) when (exception is HttpRequestException or System.Text.Json.JsonException
            || (exception is OperationCanceledException && !cancellationToken.IsCancellationRequested))
        {
            throw new BadRequestException("unreachable", "apiKey");
        }
        return ViewOf(body?["data"]);
    }

    // "limit" is the key's cap in dollars, "limit_remaining" what is left of it, "limit_reset" how often it starts over.
    private static KeyCheckView ViewOf(JsonNode? data)
    {
        var limit = Number(data?["limit"]);
        if (limit == null)
        {
            return new KeyCheckView(true, "The key works", "No limit on the key", null);
        }
        var left = Number(data?["limit_remaining"]) ?? limit.Value;
        var limitLabel = LimitLabel(limit.Value, data?["limit_reset"]?.GetValue<string>());
        return left <= 0m
            ? new KeyCheckView(false, "The key works, but its limit is used up", MoneyLabels.Left(0m), limitLabel)
            : new KeyCheckView(true, "The key works", MoneyLabels.Left(left), limitLabel);
    }

    private static string LimitLabel(decimal limit, string? reset)
    {
        var amount = "$" + limit.ToString(limit % 1m == 0m ? "0" : "0.00", CultureInfo.InvariantCulture);
        return reset is "daily" or "weekly" or "monthly" ? $"{amount} {reset} limit" : $"{amount} limit";
    }

    private static decimal? Number(JsonNode? node) => node is JsonValue value && value.TryGetValue<decimal>(out var number) ? number : null;

    private async Task RecordAsync(Guid providerId, KeyCheckView? view, CancellationToken cancellationToken)
    {
        var status = ProviderStatus.KeyRefused;
        if (view != null)
        {
            status = view.Works ? ProviderStatus.Working : ProviderStatus.NoCredit;
        }
        await health.ReportAsync(providerId, status, cancellationToken);
        if (view == null || providerId == LlmProviders.ENVIRONMENT_ID)
        {
            return;
        }
        await db.LlmProviders.Where(p => p.Id == providerId && p.DeletedAt == null && p.Kind == ProviderKind.OpenRouter)
            .ExecuteUpdateAsync(set => set.SetProperty(p => p.CreditLabel, view.CreditLabel).SetProperty(p => p.LimitLabel, view.LimitLabel), cancellationToken);
    }
}
