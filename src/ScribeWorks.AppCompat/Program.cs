using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using ScribeWorks.AppCompat.Api;
using ScribeWorks.AppCompat.Checks;
using ScribeWorks.AppCompat.Journeys;
using ScribeWorks.AppCompat.AppReleases;
using ScribeWorks.AppCompat.Spec;

// Checks that a server change keeps working for the app builds people already have. See docs: run from the repository root,
//   dotnet run --project src/ScribeWorks.AppCompat -- [spec [--check] | api | journeys [--server <url>] [--old-servers]]
// Exit codes: 0 passed, 1 a check failed, 2 the check could not run.
var root = RepositoryRoot.Find(Directory.GetCurrentDirectory());
if (root == null)
{
    await Console.Error.WriteLineAsync("Run this from the repository root.");
    return (int)CheckResult.CouldNotRun;
}

var builder = Host.CreateApplicationBuilder(args);
builder.Logging.ClearProviders();
var services = builder.Services;
services.AddSingleton(TimeProvider.System);
services.AddHttpClient();
services.AddSingleton(Console.Out);
services.AddSingleton<ISupportedReleases>(provider => new GitSupportedReleases(root, provider.GetRequiredService<TimeProvider>()));
services.AddSpecCheck().AddApiCheck().AddJourneysCheck();
services.AddSingleton<CheckRunner>();
using var host = builder.Build();

using var cancel = new CancellationTokenSource();
Console.CancelKeyPress += (_, e) =>
{
    e.Cancel = true;
    cancel.Cancel();
};
return await host.Services.GetRequiredService<CheckRunner>().RunAsync(args, root, cancel.Token);
