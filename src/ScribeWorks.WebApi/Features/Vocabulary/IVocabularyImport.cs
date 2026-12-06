using ScribeWorks.WebApi.Features.Vocabulary.Contracts;

namespace ScribeWorks.WebApi.Features.Vocabulary;

// C-V5 and C-V6, reached after VocabularyGuards. Export returns the CSV text of a valid list ("mine" or "server").
public interface IVocabularyImport
{
    Task<ImportPreviewView> PreviewAsync(ImportRequest request);

    Task<ImportResultView> ImportAsync(ImportRequest request);

    Task<string> ExportAsync(string list);
}
