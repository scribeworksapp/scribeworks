import Foundation

/// Streaming linear resampler for mono audio, the same as the Android module's Resampler.kt: the last input sample
/// and the fractional position carry between calls, so the output has no seam at the buffer edges.
struct LinearResampler {
  private let step: Double
  private var position = 0.0
  private var carry: Float = 0
  private var hasCarry = false

  init(inRate: Int, outRate: Int) { step = Double(inRate) / Double(outRate) }

  mutating func process(_ input: [Float]) -> [Float] {
    let size = input.count + (hasCarry ? 1 : 0)
    if size == 0 { return [] }
    func at(_ index: Int) -> Float {
      if hasCarry { return index == 0 ? carry : input[index - 1] }
      return input[index]
    }
    var out: [Float] = []
    out.reserveCapacity(Int(Double(input.count) / step) + 2)
    while true {
      let index = Int(position)
      if index + 1 >= size { break }
      let fraction = Float(position - Double(index))
      let a = at(index)
      out.append(a + (at(index + 1) - a) * fraction)
      position += step
    }
    carry = at(size - 1)
    hasCarry = true
    position -= Double(size - 1)
    return out
  }
}

/// One open Ogg Opus file: libopus decodes to 48 kHz, which is mixed down to mono and resampled to 16 kHz.
final class OpusDecodeSession: AudioDecodeSession {
  // Longest Opus frame: 120 ms at 48 kHz per channel.
  private static let maxFrameSamples = 5_760

  private let stream: OggOpusStream
  private let decoder: OpaquePointer
  private var resampler = LinearResampler(inRate: opusRate, outRate: 16_000)
  private var nextPacket: Int
  // 48 kHz granule position of the next sample the decoder will produce.
  private var position: Int64
  // First granule position to keep (fromMs, plus the pre-skip) and the end of the audio (the last page's granule).
  private let keepFrom: Int64
  private let keepUntil: Int64
  private var pending: [Float] = []
  private let startMs: Double
  private var produced: Int64 = 0

  init(url: URL, fromMs: Double) throws {
    guard let data = try? Data(contentsOf: url, options: .mappedIfSafe),
      let stream = try? OggOpusStream(data: data)
    else { throw UnsupportedAudioException() }
    var error: Int32 = 0
    guard let decoder = opus_decoder_create(Int32(opusRate), Int32(stream.head.channels), &error), error == 0
    else { throw UnsupportedAudioException() }
    let point = stream.seek(fromMs: fromMs)
    self.stream = stream
    self.decoder = decoder
    self.nextPacket = point.packetIndex
    self.position = point.startGranule
    self.keepFrom = Int64((fromMs * Double(opusRate) / 1000).rounded()) + Int64(stream.head.preSkip)
    self.keepUntil = stream.packets.last?.endGranule ?? 0
    self.startMs = fromMs
  }

  deinit { opus_decoder_destroy(decoder) }

  /// Up to `chunkMs` of audio as float32 bytes, or nil at the end of the file.
  func read(chunkMs: Int) -> (startMs: Double, data: Data)? {
    let wanted = 16 * chunkMs
    while pending.count < wanted && nextPacket < stream.packets.count {
      decodeNextPacket()
    }
    if pending.isEmpty { return nil }
    let count = min(wanted, pending.count)
    let samples = Array(pending[0..<count])
    pending.removeFirst(count)
    let chunkStart = startMs + Double(produced) * 1000 / 16_000
    produced += Int64(count)
    return (chunkStart, samples.withUnsafeBufferPointer { Data(buffer: $0) })
  }

  func close() {}

  private func decodeNextPacket() {
    let packet = stream.packets[nextPacket]
    nextPacket += 1
    let channels = stream.head.channels
    var pcm = [Float](repeating: 0, count: OpusDecodeSession.maxFrameSamples * channels)
    let bytes = stream.bytes(of: packet)
    let frames = Int(
      bytes.withUnsafeBufferPointer {
        opus_decode_float(decoder, $0.baseAddress, Int32($0.count), &pcm, Int32(OpusDecodeSession.maxFrameSamples), 0)
      })
    // A corrupt packet decodes to nothing: skip it, but keep the clock moving by the samples it should have held.
    let decoded = frames > 0 ? frames : 0
    let start = position
    position += Int64(frames > 0 ? frames : packet.samples)
    let from = max(Int(keepFrom - start), 0)
    let to = min(Int(keepUntil - start), decoded)
    guard from < to else { return }
    var mono = [Float](repeating: 0, count: to - from)
    for frame in from..<to {
      var sum: Float = 0
      for channel in 0..<channels { sum += pcm[frame * channels + channel] }
      mono[frame - from] = sum / Float(channels)
    }
    pending.append(contentsOf: resampler.process(mono))
  }
}
