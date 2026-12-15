using System.IO.Compression;
using System.Text.Json.Nodes;

namespace ScribeWorks.WebApi.Tests.Corrections.Export;

// An export zip read back (ManifestText is the raw file, for checks on the final newline): manifest lines, export.json, the entry names in order, and each clip's bytes by entry name.
public sealed record ExportZip(IReadOnlyList<JsonObject> Manifest, JsonObject Summary, IReadOnlyList<string> Names, IReadOnlyDictionary<string, byte[]> Wavs, string ManifestText)
{
    public static async Task<ExportZip> ReadAsync(HttpResponseMessage response)
    {
        var bytes = await response.Content.ReadAsByteArrayAsync();
        using var archive = new ZipArchive(new MemoryStream(bytes), ZipArchiveMode.Read);
        var names = archive.Entries.Select(e => e.FullName).ToList();
        var wavs = new Dictionary<string, byte[]>();
        var manifest = new List<JsonObject>();
        JsonObject? summary = null;
        var manifestText = string.Empty;
        foreach (var entry in archive.Entries)
        {
            await using var stream = await entry.OpenAsync();
            using var content = new MemoryStream();
            await stream.CopyToAsync(content);
            if (entry.FullName == "manifest.jsonl")
            {
                manifestText = System.Text.Encoding.UTF8.GetString(content.ToArray());
                manifest.AddRange(manifestText.Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(l => JsonNode.Parse(l)!.AsObject()));
            }
            else if (entry.FullName == "export.json")
            {
                summary = JsonNode.Parse(content.ToArray())!.AsObject();
            }
            else if (entry.FullName.EndsWith(".wav", StringComparison.Ordinal))
            {
                wavs[entry.FullName] = content.ToArray();
            }
        }

        return new ExportZip(manifest, summary ?? throw new InvalidOperationException("The zip has no export.json."), names, wavs, manifestText);
    }
}
