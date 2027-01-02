using System.Reflection;
using System.Text.Json.Serialization;
using Agoda.IoC.NetCore;
using Microsoft.AspNetCore.Http.Connections;
using ScribeWorks.WebApi;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Backups;
using ScribeWorks.WebApi.Features.Backups.Restore;
using ScribeWorks.WebApi.Features.Recordings.Blobs;
using ScribeWorks.WebApi.Features.DeviceSessions;
using ScribeWorks.WebApi.Features.Findings;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Features.Transcription.Engine.Cloud;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Live.Access;
using ScribeWorks.WebApi.Features.Live.Scale;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Infrastructure.Identity.Entra;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;
using ScribeWorks.WebApi.Infrastructure.Mcp;
using Serilog;

// A restore command runs instead of the server, so this comes before anything is built.
if (BackupCommands.Handles(args))
{
    return await BackupCommands.RunAsync(args);
}

var builder = WebApplication.CreateBuilder(args);

// Serilog replaces the logger factory, so levels live under Serilog:MinimumLevel
// rather than Logging:LogLevel. The console sink keeps `docker logs` working;
// Seq is posted to directly only when SCRIBEWORKS_SEQ_URL is set, so tests and local
// dev never reach for it. Configured from the service provider, not here, because
// WebApplicationFactory-based tests append their config overrides after this
// top-level code has run.
// preserveStaticLogger keeps each host's logger its own, so one test host being
// disposed can't close the static logger another is still writing through.
// writeToProviders is on only when OTLP logs are exported, so those events reach that
// provider. The setup clears the framework providers in that case.
var exportLogs = OpenTelemetrySetup.AddScribeWorksOpenTelemetry(builder);
builder.Services.AddSerilog((services, logger) =>
{
    var configuration = services.GetRequiredService<IConfiguration>();
    logger.ReadFrom.Configuration(configuration)
        .Enrich.FromLogContext()
        .Enrich.WithProperty("Application", "scribe-works")
        .WriteTo.Console();
    var seqUrl = configuration["SCRIBEWORKS_SEQ_URL"];
    if (!string.IsNullOrWhiteSpace(seqUrl))
    {
        logger.WriteTo.Seq(seqUrl, apiKey: configuration["SCRIBEWORKS_SEQ_API_KEY"]);
    }
}, preserveStaticLogger: true, writeToProviders: exportLogs);

// Resolve the path at runtime, not builder time, for the same reason.
builder.Services.AddScribeWorksDatabase();
builder.Services.AddScribeWorksBlobStore();
builder.Services.AddScribeWorksBackups();
builder.Services.AddScribeWorksAuth();
builder.AddScribeWorksFindings();
builder.Services.AddScribeWorksMcp();
builder.Services.AddScribeWorksLlm();
builder.Services.AddScribeWorksSpeech();
builder.Services.AddWebhookHttpClients();
builder.Services.AddProxyHttpClients();
builder.Services.AutoWireAssembly([ApiMarker.Assembly], isMockMode: false);
// Framework registration: the AGENTS.md "no services.Add* in Program.cs" rule is
// about our own types. Tests swap in a FakeTimeProvider.
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddControllers()
    .AddJsonOptions(options => options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
// Live updates (Features/Live): the hub's own frames use the same JSON as MVC, camelCase (SignalR's default) with enums
// as strings. ILiveEvents serialises each event with the MVC options themselves. With SCRIBEWORKS_REDIS_URL set, group sends
// fan out to every instance through Redis (Features/Live/Scale).
builder.Services.AddSignalR()
    .AddJsonProtocol(options => options.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter()))
    .AddLiveScale();

var app = builder.Build();

// A bad proxy sign-in setting or SCRIBEWORKS_TRUSTED_PROXIES entry stops startup before the migrations touch the database.
// Read from app.Configuration, which holds every override by now.
var proxySignIn = app.Services.GetRequiredService<ProxySignInSettings>();
_ = app.Services.GetRequiredService<EntraProxySettings>();
_ = app.Services.GetRequiredService<McpGatewaySettings>();
var trustedProxies = TrustedProxiesSetup.Parse(app.Configuration[TrustedProxiesSetup.CONFIG_KEY]);
// A bad extra public URL, or a bad advertised MCP address, stops startup the same way a bad trusted-proxy entry does.
PublicOrigins.Parse(app.Configuration[PublicOrigins.EXTRA_URLS_SETTING]);
PublicUrls.Advertised(app.Configuration[PublicUrls.MCP_URL_SETTING]);
if (proxySignIn.IsConfigured && string.IsNullOrWhiteSpace(app.Configuration[DeviceSignIn.PUBLIC_URL_SETTING]))
{
    app.Logger.LogWarning(
        "Proxy sign-in is on but {Setting} is not set, so the phone's sign-in issuer is this server's internal address. Set it to the public address people use.",
        DeviceSignIn.PUBLIC_URL_SETTING);
}

await app.MigrateScribeWorksDatabaseAsync();

// SPA assets ship inside wwwroot (built there by src/ScribeWorks.Client). Static files
// sit before authentication: the shell is public, the data it fetches is not.
// First, so plain-header mode reads the raw peer before X-Forwarded-For runs, then forwarded headers (opt-in).
app.UseProxyPeerCapture();
app.UseScribeWorksTrustedProxies(trustedProxies);
app.UseStaticFiles();
app.UseWebSockets();
// The phone's /api/app/ path is rewritten here, before routing.
app.UseMiddleware<AppPathMiddleware>();
app.UseRouting();
app.UseMiddleware<HubOriginGuard>();
app.UseScribeWorksAuth();

// The Docker build stamps the commit into the informational version
// (-p:SourceRevisionId=$SOURCE_COMMIT, "1.0.0+<sha>"), so /health names the
// running build rather than a static 1.0.0 every image shares.
var version = ApiMarker.Assembly
    .GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion ?? "unknown";
app.MapGet("/health", () => Results.Ok(new { status = "ok", version })).AllowAnonymous();
app.MapControllers();
app.MapScribeWorksMcp();
// Live updates: WebSockets, then Server-Sent Events, then long polling for networks that block the first. A connection
// closes when its cookie or bearer expires.
app.MapHub<LiveHub>(LiveHub.PATH, options =>
{
    options.Transports = HttpTransportType.WebSockets | HttpTransportType.ServerSentEvents | HttpTransportType.LongPolling;
    options.CloseOnAuthenticationExpiration = true;
});
// Unknown routes fall back to the SPA for client-side routing, except under
// /api and /hubs, which must keep returning 404 rather than the SPA shell.
app.MapFallback("/api/{**path}", () => Results.NotFound());
app.MapFallback("/hubs/{**path}", () => Results.NotFound());
app.MapFallbackToFile("index.html").AllowAnonymous();

await app.RunAsync();
return 0;
