using System.Buffers.Binary;
using ScribeWorks.WebApi.Features.Corrections.Export;

namespace ScribeWorks.WebApi.Tests.Corrections.Export;

[TestFixture]
public class WavClipTests
{
    [Test]
    public void From_WhenSamplesGiven_ShouldWriteA44ByteHeaderFor16kHzMono16Bit()
    {
        var bytes = WavClip.From(new float[160]);

        bytes.Length.ShouldBe(44 + 320);
        System.Text.Encoding.ASCII.GetString(bytes, 0, 4).ShouldBe("RIFF");
        BinaryPrimitives.ReadInt32LittleEndian(bytes.AsSpan(4)).ShouldBe(36 + 320);
        System.Text.Encoding.ASCII.GetString(bytes, 8, 8).ShouldBe("WAVEfmt ");
        BinaryPrimitives.ReadInt16LittleEndian(bytes.AsSpan(20)).ShouldBe((short)1);
        BinaryPrimitives.ReadInt16LittleEndian(bytes.AsSpan(22)).ShouldBe((short)1);
        BinaryPrimitives.ReadInt32LittleEndian(bytes.AsSpan(24)).ShouldBe(16000);
        BinaryPrimitives.ReadInt32LittleEndian(bytes.AsSpan(28)).ShouldBe(32000);
        BinaryPrimitives.ReadInt16LittleEndian(bytes.AsSpan(32)).ShouldBe((short)2);
        BinaryPrimitives.ReadInt16LittleEndian(bytes.AsSpan(34)).ShouldBe((short)16);
        System.Text.Encoding.ASCII.GetString(bytes, 36, 4).ShouldBe("data");
        BinaryPrimitives.ReadInt32LittleEndian(bytes.AsSpan(40)).ShouldBe(320);
    }

    [Test]
    public void From_WhenSamplesCameFrom16BitValues_ShouldRoundTripThemExactly()
    {
        short[] values = [0, 1, -1, 12345, -12345, short.MaxValue, short.MinValue];
        var samples = values.Select(v => v / 32768f).ToArray();

        var bytes = WavClip.From(samples);

        var back = Enumerable.Range(0, values.Length).Select(i => BinaryPrimitives.ReadInt16LittleEndian(bytes.AsSpan(44 + i * 2))).ToArray();
        back.ShouldBe(values);
    }

    [Test]
    public void From_WhenSamplesAreOutOfRange_ShouldClamp()
    {
        var bytes = WavClip.From([1.5f, -1.5f, 1f, -1f]);

        BinaryPrimitives.ReadInt16LittleEndian(bytes.AsSpan(44)).ShouldBe(short.MaxValue);
        BinaryPrimitives.ReadInt16LittleEndian(bytes.AsSpan(46)).ShouldBe(short.MinValue);
        BinaryPrimitives.ReadInt16LittleEndian(bytes.AsSpan(48)).ShouldBe(short.MaxValue);
        BinaryPrimitives.ReadInt16LittleEndian(bytes.AsSpan(50)).ShouldBe(short.MinValue);
    }

    [Test]
    public void From_WhenNoSamples_ShouldWriteOnlyTheHeader()
    {
        WavClip.From([]).Length.ShouldBe(44);
    }
}
