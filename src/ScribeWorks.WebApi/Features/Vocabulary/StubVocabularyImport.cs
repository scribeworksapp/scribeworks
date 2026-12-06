using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Vocabulary.Contracts;

namespace ScribeWorks.WebApi.Features.Vocabulary;

// Returns the preview, result and CSV goldens (src/contracts/vocabulary) whatever the request holds.
#pragma warning disable S1135
// TODO: replace with the real CSV reader and writer that goes through VocabularyWriter.
#pragma warning restore S1135
[RegisterPerRequest(For = typeof(IVocabularyImport))]
public sealed class StubVocabularyImport : IVocabularyImport
{
    private static readonly Guid RecordingId = Guid.Parse("2f1c0c7e-5a3b-4a39-8c8e-0d7f4a9b1c01");

    public Task<ImportPreviewView> PreviewAsync(ImportRequest request) => Task.FromResult(new ImportPreviewView(
        [
            new ImportRowView(2, "Northwind", ["north wind"], "new", "New", false),
            new ImportRowView(3, "Halyard", ["hallyard"], "addsHeardAs", "Adds 1 heard-as", false),
            new ImportRowView(4, "Tomasz", ["thomas"], "new", "New · common word", true),
            new ImportRowView(5, "S3", ["s three"], "skipped", "Skipped · already there", false),
            new ImportRowView(31, string.Empty, ["grafana"], "problem", "Row 31 · no write-as", false),
        ],
        "2 new · 1 adds heard-as forms · 1 skipped · 1 problem.",
        3));

    public Task<ImportResultView> ImportAsync(ImportRequest request) =>
        Task.FromResult(new ImportResultView(2, 1, new AffectedView(4, [RecordingId], "4 other recordings say “cube control”")));

    public Task<string> ExportAsync(string list) =>
        Task.FromResult("write_as,heard_as,note\nkubectl,cube control,\nMinIO,min io|mini o,Our object store\nGrafana Loki,,\n");
}
