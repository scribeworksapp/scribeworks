using ScribeWorks.WebApi.Features.Transcription.Memory;

namespace ScribeWorks.WebApi.Tests.Transcription.Admin;

// ServerMemory reads trees of fake files that stand in for / on a real machine.
[TestFixture]
public class LocalServerMemoryTests
{
    private string _root = null!;

    [SetUp]
    public void MakeRoot() => _root = Directory.CreateTempSubdirectory("server-memory-").FullName;

    [TearDown]
    public void RemoveRoot() => Directory.Delete(_root, true);

    private void Write(string relativePath, string text)
    {
        var path = Path.Combine(_root, relativePath);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, text);
    }

    private long? Limit() => ServerMemory.Under(_root).LimitBytes();

    private void MemInfo(long kb) => Write("proc/meminfo", $"MemTotal:       {kb} kB\nMemFree:         1000 kB\n");

    [Test]
    public void LimitBytes_WhenCgroupV2HasALimit_ShouldUseIt()
    {
        MemInfo(16_000_000);
        Write("sys/fs/cgroup/memory.max", "1610612736\n");
        // v1 is ignored once v2 answers.
        Write("sys/fs/cgroup/memory/memory.limit_in_bytes", "2147483648\n");

        Limit().ShouldBe(1_610_612_736);
    }

    [Test]
    public void LimitBytes_WhenCgroupV2IsMaxAndV1HasALimit_ShouldUseV1()
    {
        MemInfo(16_000_000);
        Write("sys/fs/cgroup/memory.max", "max\n");
        Write("sys/fs/cgroup/memory/memory.limit_in_bytes", "2147483648\n");

        Limit().ShouldBe(2_147_483_648);
    }

    [Test]
    public void LimitBytes_WhenOnlyCgroupV1_ShouldUseIt()
    {
        MemInfo(16_000_000);
        Write("sys/fs/cgroup/memory/memory.limit_in_bytes", "3221225472\n");

        Limit().ShouldBe(3_221_225_472);
    }

    [Test]
    public void LimitBytes_WhenCgroupsSayNoneOrUnreal_ShouldUseMemTotal()
    {
        MemInfo(16_000_000);
        Write("sys/fs/cgroup/memory.max", "max\n");
        Write("sys/fs/cgroup/memory/memory.limit_in_bytes", "9223372036854771712\n");

        Limit().ShouldBe(16_000_000L * 1024);
    }

    [Test]
    public void LimitBytes_WhenOnlyMeminfo_ShouldReadMemTotalInKilobytes()
    {
        MemInfo(8_000_000);

        Limit().ShouldBe(8_000_000L * 1024);
    }

    [Test]
    public void LimitBytes_WhenTheCgroupLimitIsAboveTheHost_ShouldCapAtTheHost()
    {
        MemInfo(1_000_000);
        Write("sys/fs/cgroup/memory.max", "34359738368\n");

        Limit().ShouldBe(1_000_000L * 1024);
    }

    [Test]
    public void LimitBytes_WhenNothingReadable_ShouldBeNull()
    {
        Limit().ShouldBeNull();
        Write("sys/fs/cgroup/memory.max", "not a number");
        Write("proc/meminfo", "garbage");

        Limit().ShouldBeNull();
    }
}
