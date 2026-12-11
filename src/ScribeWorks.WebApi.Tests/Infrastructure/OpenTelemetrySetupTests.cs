using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Time.Testing;
using OpenTelemetry.Logs;
using OpenTelemetry.Metrics;
using OpenTelemetry.Trace;
using ScribeWorks.WebApi.Infrastructure;

// The file stays beside the setup it covers, but this namespace must not be
// Tests.Infrastructure. That name hides ScribeWorks.WebApi.Infrastructure from every
// other fixture that writes Infrastructure.BadRequestException and the like.
namespace ScribeWorks.WebApi.Tests;

// The host reads the process environment while it is built, so these tests set the variables first and put them back.
[TestFixture]
[NonParallelizable]
public class OpenTelemetrySetupTests
{
    private const string ENDPOINT = "http://127.0.0.1:9";

    [TestCase(null, null, false)]
    [TestCase("", null, false)]
    [TestCase("   ", null, false)]
    [TestCase("http://collector.example:4318", null, true)]
    [TestCase("http://collector.example:4318", "", true)]
    [TestCase("http://collector.example:4318", "otlp", true)]
    [TestCase("http://collector.example:4318", "OTLP", true)]
    [TestCase("http://collector.example:4318", " none ", false)]
    [TestCase("http://collector.example:4318", "NONE", false)]
    [TestCase("http://collector.example:4318", "console", false)]
    [TestCase("http://collector.example:4318", "otlp,console", true)]
    [TestCase("http://collector.example:4318", "console, otlp", true)]
    [TestCase("http://collector.example:4318", "otlp,none", false)]
    public void LogsEnabled_WhenEndpointAndExporter_ShouldFollowTheGate(string? endpoint, string? exporter, bool expected)
    {
        OpenTelemetrySetup.LogsEnabled(endpoint, exporter).ShouldBe(expected);
    }

    [TestCase(null, null, false)]
    [TestCase("http://collector.example:4318", null, true)]
    [TestCase("http://collector.example:4318", "none", false)]
    [TestCase("http://collector.example:4318", "otlp", true)]
    public void MetricsEnabled_WhenEndpointAndExporter_ShouldFollowTheGate(string? endpoint, string? exporter, bool expected)
    {
        OpenTelemetrySetup.MetricsEnabled(endpoint, exporter).ShouldBe(expected);
    }

    [Test]
    public void Host_WhenEndpointMissing_ShouldNotRegisterOtlp()
    {
        WithEnvironment(
            () =>
            {
                using var host = StartHost();
                host.Factory.Services.GetService<MeterProvider>().ShouldBeNull();
                host.Factory.Services.GetService<TracerProvider>().ShouldBeNull();
                OpenTelemetryLoggers(host.Factory).ShouldBeEmpty();
            },
            (OpenTelemetrySetup.ENDPOINT_VARIABLE, null),
            (OpenTelemetrySetup.LOGS_EXPORTER_VARIABLE, null),
            (OpenTelemetrySetup.METRICS_EXPORTER_VARIABLE, null));
    }

    [Test]
    public void Host_WhenEndpointSet_ShouldRegisterLogsAndMetricsButNotTraces()
    {
        WithEnvironment(
            () =>
            {
                using var host = StartHost();
                host.Factory.Services.GetService<MeterProvider>().ShouldNotBeNull();
                host.Factory.Services.GetService<TracerProvider>().ShouldBeNull();
                OpenTelemetryLoggers(host.Factory).ShouldNotBeEmpty();
            },
            (OpenTelemetrySetup.ENDPOINT_VARIABLE, ENDPOINT),
            (OpenTelemetrySetup.LOGS_EXPORTER_VARIABLE, null),
            (OpenTelemetrySetup.METRICS_EXPORTER_VARIABLE, null));
    }

    [Test]
    public void Host_WhenExportersAreNone_ShouldNotRegisterOtlp()
    {
        WithEnvironment(
            () =>
            {
                using var host = StartHost();
                host.Factory.Services.GetService<MeterProvider>().ShouldBeNull();
                host.Factory.Services.GetService<TracerProvider>().ShouldBeNull();
                OpenTelemetryLoggers(host.Factory).ShouldBeEmpty();
            },
            (OpenTelemetrySetup.ENDPOINT_VARIABLE, ENDPOINT),
            (OpenTelemetrySetup.LOGS_EXPORTER_VARIABLE, "none"),
            (OpenTelemetrySetup.METRICS_EXPORTER_VARIABLE, "none"));
    }

    private static List<ILoggerProvider> OpenTelemetryLoggers(Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactory<ApiMarker> factory)
        => factory.Services.GetServices<ILoggerProvider>().Where(provider => provider is OpenTelemetryLoggerProvider).ToList();

    private static Host StartHost()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        var factory = TestAppFactory.Create(
            dbPath,
            "otel@example.test",
            new FakeTimeProvider(new DateTimeOffset(2026, 1, 2, 3, 4, 5, TimeSpan.Zero)));
        return new Host(factory, dbPath);
    }

    private static void WithEnvironment(Action body, params (string Name, string? Value)[] variables)
    {
        var previous = new (string Name, string? Value)[variables.Length];
        for (var i = 0; i < variables.Length; i++)
        {
            previous[i] = (variables[i].Name, Environment.GetEnvironmentVariable(variables[i].Name));
            Environment.SetEnvironmentVariable(variables[i].Name, variables[i].Value);
        }

        try
        {
            body();
        }
        finally
        {
            foreach (var (name, value) in previous)
            {
                Environment.SetEnvironmentVariable(name, value);
            }
        }
    }

    private sealed class Host(Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactory<ApiMarker> factory, string dbPath) : IDisposable
    {
        public Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactory<ApiMarker> Factory { get; } = factory;

        public void Dispose()
        {
            Factory.Dispose();
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }
}
