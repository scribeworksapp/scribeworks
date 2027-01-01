using OpenTelemetry.Logs;
using OpenTelemetry.Metrics;
using ScribeWorks.WebApi.Features.Backups;

namespace ScribeWorks.WebApi.Infrastructure;

// Logs and metrics leave over OTLP only when OTEL_EXPORTER_OTLP_ENDPOINT is set. AddOtlpExporter
// reads that variable, OTEL_EXPORTER_OTLP_PROTOCOL and OTEL_SERVICE_NAME from the process environment.
// The gate uses the same variables: without an endpoint the SDK would export to localhost and a local
// run with no collector would log connection errors. OTEL_LOGS_EXPORTER or OTEL_METRICS_EXPORTER set
// to none turns that signal off. Tracing is not registered.
public static class OpenTelemetrySetup
{
    public const string ENDPOINT_VARIABLE = "OTEL_EXPORTER_OTLP_ENDPOINT";

    public const string LOGS_EXPORTER_VARIABLE = "OTEL_LOGS_EXPORTER";

    public const string METRICS_EXPORTER_VARIABLE = "OTEL_METRICS_EXPORTER";

    public static bool LogsEnabled(string? endpoint, string? logsExporter)
        => HasEndpoint(endpoint) && ExporterUsesOtlp(logsExporter);

    public static bool MetricsEnabled(string? endpoint, string? metricsExporter)
        => HasEndpoint(endpoint) && ExporterUsesOtlp(metricsExporter);

    // True when logs are exported. Program.cs turns on Serilog's provider forwarding only then.
    public static bool AddScribeWorksOpenTelemetry(WebApplicationBuilder builder)
    {
        var endpoint = Environment.GetEnvironmentVariable(ENDPOINT_VARIABLE);
        var logs = LogsEnabled(endpoint, Environment.GetEnvironmentVariable(LOGS_EXPORTER_VARIABLE));
        var metrics = MetricsEnabled(endpoint, Environment.GetEnvironmentVariable(METRICS_EXPORTER_VARIABLE));
        if (logs)
        {
            // Forwarding also delivers events to every framework provider still registered, so the
            // console provider has to go. The Serilog console sink keeps `docker logs` working.
            builder.Logging.ClearProviders();
        }

        if (!logs && !metrics)
        {
            return false;
        }

        var telemetry = builder.Services.AddOpenTelemetry();
        if (metrics)
        {
            telemetry.WithMetrics(meters => meters
                .AddAspNetCoreInstrumentation()
                .AddRuntimeInstrumentation()
                .AddMeter(BackupsSetup.METER_NAME)
                .AddOtlpExporter());
        }

        if (logs)
        {
            telemetry.WithLogging(
                logging => logging.AddOtlpExporter(),
                options => options.IncludeFormattedMessage = true);
        }

        return logs;
    }

    private static bool HasEndpoint(string? endpoint) => !string.IsNullOrWhiteSpace(endpoint);

    // Unset means otlp, the spec default once an endpoint is configured. none turns the signal off
    // even if otlp is also listed. Any other value exports only when it names otlp.
    private static bool ExporterUsesOtlp(string? exporter)
    {
        if (string.IsNullOrWhiteSpace(exporter))
        {
            return true;
        }

        var usesOtlp = false;
        foreach (var part in exporter.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries))
        {
            if (part.Equals("none", StringComparison.OrdinalIgnoreCase))
            {
                return false;
            }

            if (part.Equals("otlp", StringComparison.OrdinalIgnoreCase))
            {
                usesOtlp = true;
            }
        }

        return usesOtlp;
    }
}
