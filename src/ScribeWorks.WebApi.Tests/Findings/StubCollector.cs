using System.Text.Json.Nodes;
using System.Threading.Channels;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace ScribeWorks.WebApi.Tests.Findings;

// A collector on this machine. The Findings package sends with an HttpClient of its own, so a named handler can't stand in.
public sealed class StubCollector : IAsyncDisposable
{
    private readonly WebApplication _app;
    private readonly Channel<JsonNode> _batches = Channel.CreateUnbounded<JsonNode>();

    public StubCollector()
    {
        var builder = WebApplication.CreateSlimBuilder();
        builder.Logging.ClearProviders();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        _app = builder.Build();
        _app.MapPost("/v1/findings", async (HttpRequest request) =>
        {
            await _batches.Writer.WriteAsync((await JsonNode.ParseAsync(request.Body))!);
            return Results.NoContent();
        });
        // Listening once built, so a fixture's ExtraConfig can name its address.
        _app.Start();
    }

    public string Address => _app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.Single() + "/v1/findings";

    // The next batch. The package gathers for 10 seconds on a clock of its own before it sends.
    public async Task<JsonNode> NextAsync()
    {
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(40));
        return await _batches.Reader.ReadAsync(limit.Token);
    }

    public bool HasMore => _batches.Reader.TryPeek(out _);

    public ValueTask DisposeAsync() => _app.DisposeAsync();
}
