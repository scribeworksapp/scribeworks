using System.Runtime.CompilerServices;
using System.Text.Json;

namespace ScribeWorks.WebApi.Tests.Transcription.Cutting;

// Reads the goldens that src/ScribeWorks.Mobile/tools/phrase-goldens.ts wrote by running the phone's own code. They are read from the
// source tree, next to this file, so no project file has to copy them.
internal static class GoldenFiles
{
    private static readonly JsonSerializerOptions _options = new(JsonSerializerDefaults.Web);

    public static T Read<T>(string name, [CallerFilePath] string here = "")
    {
        var path = Path.Combine(Path.GetDirectoryName(here)!, "goldens", name);
        return JsonSerializer.Deserialize<T>(File.ReadAllText(path), _options)!;
    }
}
