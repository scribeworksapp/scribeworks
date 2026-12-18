using System.Globalization;
using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Transcription.Memory;

// Reads the memory this instance may use: the container's cgroup v2 limit, then cgroup v1, then the host's total. A limit of
// "max", or one far beyond any real machine (cgroup v1 writes a huge number for "none"), counts as no limit at that source.
// A limit above the host's own memory is capped to it.
[RegisterSingleton(For = typeof(IServerMemory))]
public sealed class ServerMemory : IServerMemory
{
    private const long UNREAL_BYTES = 1L << 50;

    private readonly string _root;

    public ServerMemory() : this("/")
    {
    }

    private ServerMemory(string root) => _root = root;

    // The root stands for "/", so a test can point at a folder of fake files.
    public static ServerMemory Under(string root) => new(root);

    public long? LimitBytes()
    {
        var host = HostTotal();
        var limit = ReadBytes("sys/fs/cgroup/memory.max") ?? ReadBytes("sys/fs/cgroup/memory/memory.limit_in_bytes");
        if (limit is { } container)
        {
            return host is { } total ? Math.Min(container, total) : container;
        }

        return host;
    }

    private long? ReadBytes(string relativePath)
    {
        var text = Read(relativePath)?.Trim();
        return long.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out var bytes) && bytes > 0 && bytes < UNREAL_BYTES ? bytes : null;
    }

    // "MemTotal:       16384000 kB"
    private long? HostTotal()
    {
        var line = Read("proc/meminfo")?.Split('\n').FirstOrDefault(l => l.StartsWith("MemTotal:", StringComparison.Ordinal));
        var parts = line?.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        return parts is { Length: >= 2 } && long.TryParse(parts[1], NumberStyles.None, CultureInfo.InvariantCulture, out var kb) && kb > 0 && kb < UNREAL_BYTES / 1024
            ? kb * 1024
            : null;
    }

    private string? Read(string relativePath)
    {
        try
        {
            var path = Path.Combine(_root, relativePath);
            return File.Exists(path) ? File.ReadAllText(path) : null;
        }
        catch (IOException)
        {
            return null;
        }
        catch (UnauthorizedAccessException)
        {
            return null;
        }
    }
}
