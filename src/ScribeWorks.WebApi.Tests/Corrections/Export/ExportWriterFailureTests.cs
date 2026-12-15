using System.IO.Compression;
using ScribeWorks.WebApi.Features.Corrections.Export;
using ScribeWorks.WebApi.Tests.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Corrections.Export;

// The writer called directly, with a store that fails.
[TestFixture]
public class ExportWriterFailureTests
{
    private static readonly ExportRun Run = new(null, null, "upload", null, null, null, null);

    private static ExportLine Line(string id) => new(id, 0, 0, 1000, "a", "b", null, null, [], Run, null, null);

    [Test]
    public async Task WriteAsync_WhenTheStoreFailsHalfWay_ShouldThrowAndLeaveNoReadableZip()
    {
        EngineRequirements.RequireFfmpeg();
        var path = Path.Combine(Path.GetTempPath(), $"export-writer-{Guid.NewGuid():N}.wav");
        await File.WriteAllBytesAsync(path, TestWav.Tone(3));
        try
        {
            var selection = new ExportSelection(
                90,
                [new ExportRecording("r0001", "p01", "good", [Line("r0001-l0000")]), new ExportRecording("r0002", "p02", "bad", [Line("r0002-l0000")])],
                []);
            var output = new MemoryStream();

            await Should.ThrowAsync<IOException>(() => new CorrectionsExportWriter(new ThrowingBlobStore(path)).WriteAsync(selection, output, CancellationToken.None));

            Should.Throw<InvalidDataException>(() => new ZipArchive(new MemoryStream(output.ToArray()), ZipArchiveMode.Read).Dispose());
        }
        finally
        {
            File.Delete(path);
        }
    }

    [Test]
    public async Task WriteAsync_WhenALeftOutReasonIsUnknown_ShouldThrow()
    {
        var selection = new ExportSelection(90, [], [new ExportLeftOut("made_up", 1)]);

        await Should.ThrowAsync<InvalidOperationException>(
            () => new CorrectionsExportWriter(new ThrowingBlobStore("none")).WriteAsync(selection, new MemoryStream(), CancellationToken.None));
    }
}
