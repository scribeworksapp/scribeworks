using System.IO.Compression;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Corrections.Export;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Tests.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Corrections.Export;

// What a client gets when the writer fails, through the export route and the real response stream. A store that fails for one key.
[TestFixture]
public class ExportWriterFailureTests : ExportWriterFixture
{
    private const string FAILING_KEY = "failing-recording";

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        var original = services.Last(d => d.ServiceType == typeof(IBlobStore));
        services.Remove(original);
        services.AddSingleton<IBlobStore>(sp => new FailingBlobStore((IBlobStore)original.ImplementationFactory!(sp), FAILING_KEY));
    };

    [SetUp]
    public void NeedFfmpeg() => EngineRequirements.RequireFfmpeg();

    // The response is an error, or it breaks off, or what arrived is not a zip that opens. Never a zip that looks complete.
    private async Task<bool> GotReadableZipAsync()
    {
        HttpResponseMessage response;
        try
        {
            response = await Client.GetAsync("/api/admin/corrections/export?days=90");
            if (response.IsSuccessStatusCode)
            {
                await ExportZip.ReadAsync(response);
            }
        }
        catch (Exception ex) when (ex is HttpRequestException or IOException or InvalidDataException or InvalidOperationException)
        {
            return false;
        }

        return response.IsSuccessStatusCode;
    }

    [Test]
    public async Task Export_WhenTheStoreFailsForTheSecondRecording_ShouldGiveNoReadableZip()
    {
        var good = await AudioKeyAsync(TestWav.Tone(3));
        Selection = new ExportSelection(
            90,
            [
                new ExportRecording("r0001", "p01", good, [Line(0, 0, 1000)]),
                new ExportRecording("r0002", "p02", FAILING_KEY, [Line(0, 0, 1000)]),
            ],
            []);

        (await GotReadableZipAsync()).ShouldBeFalse();
    }

    [Test]
    public async Task Export_WhenALeftOutReasonIsUnknown_ShouldGiveNoReadableZip()
    {
        Selection = new ExportSelection(90, [], [new ExportLeftOut("made_up", 1)]);

        (await GotReadableZipAsync()).ShouldBeFalse();
    }
}
