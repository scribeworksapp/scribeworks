import AVFoundation
import ExpoModulesCore

final class UnsupportedAudioException: Exception {
  override var code: String { "ERR_UNSUPPORTED_AUDIO" }
  override var reason: String { "This audio format is not supported" }
}

/// One open file, read in chunks of 16 kHz mono float32 from `fromMs` on.
protocol AudioDecodeSession: AnyObject {
  /// Up to `chunkMs` of audio as float32 bytes, or nil at the end of the file.
  func read(chunkMs: Int) -> (startMs: Double, data: Data)?
  func close()
}

/// A bare file path has no scheme, so `URL(string:)` would make a relative URL out of it: read it as a path instead.
func resolveAudioURL(_ uri: String) -> URL? {
  guard let url = URL(string: uri), url.scheme != nil else {
    return uri.isEmpty ? nil : URL(fileURLWithPath: uri)
  }
  return url
}

/// Ogg Opus goes through libopus (AVFoundation can't read it); every other format through AVAssetReader.
func openDecodeSession(uri: String, fromMs: Double) throws -> AudioDecodeSession {
  guard let url = resolveAudioURL(uri) else { throw UnsupportedAudioException() }
  if url.isFileURL && OggOpusStream.sniff(url: url) {
    return try OpusDecodeSession(url: url, fromMs: fromMs)
  }
  return try AssetDecodeSession(url: url, fromMs: fromMs)
}

/// AVAssetReader converts to 16 kHz mono float32 itself.
final class AssetDecodeSession: AudioDecodeSession {
  private let reader: AVAssetReader
  private let output: AVAssetReaderTrackOutput
  private let startMs: Double
  private var produced: Int64 = 0

  init(url: URL, fromMs: Double) throws {
    let asset = AVURLAsset(url: url)
    guard let track = asset.tracks(withMediaType: .audio).first,
      let reader = try? AVAssetReader(asset: asset)
    else { throw UnsupportedAudioException() }
    let settings: [String: Any] = [
      AVFormatIDKey: kAudioFormatLinearPCM,
      AVSampleRateKey: 16_000,
      AVNumberOfChannelsKey: 1,
      AVLinearPCMBitDepthKey: 32,
      AVLinearPCMIsFloatKey: true,
      AVLinearPCMIsBigEndianKey: false,
      AVLinearPCMIsNonInterleaved: false,
    ]
    let output = AVAssetReaderTrackOutput(track: track, outputSettings: settings)
    guard reader.canAdd(output) else { throw UnsupportedAudioException() }
    reader.add(output)
    if fromMs > 0 {
      reader.timeRange = CMTimeRange(
        start: CMTime(seconds: fromMs / 1000, preferredTimescale: 16_000), duration: .positiveInfinity)
    }
    guard reader.startReading() else { throw UnsupportedAudioException() }
    self.reader = reader
    self.output = output
    self.startMs = fromMs
  }

  /// Up to `chunkMs` of audio as float32 bytes, or nil at the end of the file.
  func read(chunkMs: Int) -> (startMs: Double, data: Data)? {
    let wanted = 16 * chunkMs * 4
    var data = Data()
    while data.count < wanted, let buffer = output.copyNextSampleBuffer() {
      guard let block = CMSampleBufferGetDataBuffer(buffer) else { continue }
      let length = CMBlockBufferGetDataLength(block)
      var bytes = [UInt8](repeating: 0, count: length)
      CMBlockBufferCopyDataBytes(block, atOffset: 0, dataLength: length, destination: &bytes)
      data.append(contentsOf: bytes)
    }
    if data.isEmpty { return nil }
    let chunkStart = startMs + Double(produced) * 1000 / 16_000
    produced += Int64(data.count / 4)
    return (chunkStart, data)
  }

  func close() { reader.cancelReading() }
}

public class AudioDecodeModule: Module {
  private var sessions: [String: AudioDecodeSession] = [:]
  private let lock = NSLock()

  public func definition() -> ModuleDefinition {
    Name("AudioDecode")

    AsyncFunction("open") { (uri: String, fromMs: Double) -> String in
      let session = try openDecodeSession(uri: uri, fromMs: fromMs)
      let id = UUID().uuidString
      self.lock.lock()
      self.sessions[id] = session
      self.lock.unlock()
      return id
    }

    // The next chunk as { startMs, data } with data = base64 of little-endian float32, or nil at the end of the file.
    AsyncFunction("read") { (id: String, chunkMs: Int) -> [String: Any]? in
      self.lock.lock()
      let session = self.sessions[id]
      self.lock.unlock()
      guard let session else { throw Exception(name: "ERR_NO_SESSION", description: "Unknown decoder \(id)") }
      guard let chunk = session.read(chunkMs: chunkMs) else { return nil }
      return ["startMs": chunk.startMs, "data": chunk.data.base64EncodedString()]
    }

    AsyncFunction("close") { (id: String) in
      self.lock.lock()
      let session = self.sessions.removeValue(forKey: id)
      self.lock.unlock()
      session?.close()
    }
  }
}
