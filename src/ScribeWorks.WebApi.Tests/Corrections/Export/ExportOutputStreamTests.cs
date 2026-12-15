using ScribeWorks.WebApi.Features.Corrections.Export;

namespace ScribeWorks.WebApi.Tests.Corrections.Export;

// The tests write synchronously on purpose: that is what the stream exists to hold.
#pragma warning disable S6966
[TestFixture]
public class ExportOutputStreamTests
{
    [Test]
    public void Write_WhenSynchronous_ShouldHoldTheBytes()
    {
        var inner = new MemoryStream();
        using var output = new ExportOutputStream(inner);

        output.Write([1, 2, 3], 0, 3);
        output.Write((ReadOnlySpan<byte>)[4]);
        output.Flush();

        inner.ToArray().ShouldBeEmpty();
    }

    [Test]
    public async Task WriteAsync_WhenBytesAreHeld_ShouldSendThemFirstInOrder()
    {
        var inner = new MemoryStream();
        await using var output = new ExportOutputStream(inner);
        output.Write([1, 2], 0, 2);

        await output.WriteAsync(new byte[] { 3, 4 });

        inner.ToArray().ShouldBe([1, 2, 3, 4]);
    }

    [Test]
    public async Task FlushAsync_WhenBytesAreHeld_ShouldSendThem()
    {
        var inner = new MemoryStream();
        await using var output = new ExportOutputStream(inner);
        output.Write([9, 8], 0, 2);
        output.Write((ReadOnlySpan<byte>)[7]);
        output.Write([6], 0, 1);

        await output.FlushAsync();

        inner.ToArray().ShouldBe([9, 8, 7, 6]);
    }

    [Test]
    public async Task DisposeAsync_WhenBytesAreHeld_ShouldNotWriteThem()
    {
        var inner = new MemoryStream();
        var output = new ExportOutputStream(inner);
        output.Write([1, 2], 0, 2);

        await output.DisposeAsync();

        inner.ToArray().ShouldBeEmpty();
    }

    [Test]
    public async Task WriteAsync_WhenNothingIsHeld_ShouldWriteOnlyTheBytes()
    {
        var inner = new MemoryStream();
        await using var output = new ExportOutputStream(inner);

        await output.WriteAsync(new byte[] { 5 }, 0, 1, CancellationToken.None);
        await output.FlushAsync();

        inner.ToArray().ShouldBe([5]);
    }

    [Test]
    public void Stream_WhenAsked_ShouldBeWriteOnlyAndNotSeekable()
    {
        using var output = new ExportOutputStream(new MemoryStream());

        output.CanWrite.ShouldBeTrue();
        output.CanSeek.ShouldBeFalse();
        output.CanRead.ShouldBeFalse();
        Should.Throw<NotSupportedException>(() => _ = output.Position);
        Should.Throw<NotSupportedException>(() => output.Seek(0, SeekOrigin.Begin));
    }
}
