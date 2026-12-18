using System.Security.Cryptography;
using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Tests.Transcription.Files;

// A small speech model for the cache tests: files of the sizes asked for, with the bytes, size and sha256 of each pinned the way the
// catalog pins the real ones.
public sealed record FakeSpeechModel(LocalSpeechModel Model, IReadOnlyDictionary<string, byte[]> ContentByUrl)
{
    public static FakeSpeechModel Make(params int[] sizes)
    {
        var id = $"fake-{Guid.NewGuid():N}";
        var content = new Dictionary<string, byte[]>();
        var files = new List<ModelFile>();
        for (var i = 0; i < sizes.Length; i++)
        {
            var bytes = new byte[sizes[i]];
            new Random(i + 1).NextBytes(bytes);
            var url = $"https://models.example.test/{id}/file{i}.bin";
            content[url] = bytes;
            files.Add(new ModelFile($"file{i}.bin", url, bytes.Length, Convert.ToHexStringLower(SHA256.HashData(bytes))));
        }

        var model = new LocalSpeechModel(id, "Fake model", SpeechEngineKind.Whisper, ["en"], "1 language", "fake/fake", new string('a', 40), files, 0);
        return new FakeSpeechModel(model, content);
    }

    public string UrlOf(int file) => Model.Files[file].Url;
}
