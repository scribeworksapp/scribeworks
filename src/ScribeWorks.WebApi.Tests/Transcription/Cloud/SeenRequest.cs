using System.Text;
using System.Text.RegularExpressions;

namespace ScribeWorks.WebApi.Tests.Transcription.Cloud;

// One request the "speech" socket saw, with its multipart body split into parts.
public sealed record SeenRequest(HttpMethod Method, Uri Uri, string? Authorization, string ContentType, byte[] Body)
{
    // The parts by name: the file part's bytes, and the text of every other part.
    public IReadOnlyDictionary<string, byte[]> Parts()
    {
        var boundary = ContentType.Split("boundary=")[1].Trim('"', ' ');
        var text = Encoding.Latin1.GetString(Body);
        var parts = new Dictionary<string, byte[]>();
        foreach (var chunk in text.Split("--" + boundary).Where(c => c.Contains("Content-Disposition")))
        {
            var headEnd = chunk.IndexOf("\r\n\r\n", StringComparison.Ordinal);
            var head = chunk[..headEnd];
            var name = Regex.Match(head, "; name=\"?([^\";\r\n]+)").Groups[1].Value;
            var content = chunk[(headEnd + 4)..];
            content = content[..^2];
            parts[name] = Encoding.Latin1.GetBytes(content);
        }

        return parts;
    }

    public string Field(string name) => Encoding.UTF8.GetString(Parts()[name]);
}
