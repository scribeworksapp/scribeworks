import Foundation

// Ogg page, packet and granule rules for Opus (RFC 3533, RFC 7845). This mirrors src/audio/oggPages.ts in the app,
// which holds the Vitest tests for the same rules; change one, change the other.

let opusRate = 48_000
// Start decoding at least 80 ms before the wanted sample so the decoder state has converged (RFC 7845 section 4.6).
let opusPrerollSamples = 3_840

struct OggFormatError: Error {}

struct OggPage {
  let continued: Bool
  let bos: Bool
  let eos: Bool
  /// 48 kHz sample count after the last packet that ends on this page; -1 when no packet ends on it.
  let granule: Int64
  /// Byte ranges (into the file) of each lacing run.
  let segments: [Range<Int>]
}

struct OpusHead {
  let channels: Int
  let preSkip: Int
  let mappingFamily: Int
}

/// One audio packet: its byte ranges (more than one when it continues over a page boundary), the 48 kHz samples it
/// decodes to, and the granule position after it.
struct OpusPacketRef {
  let parts: [Range<Int>]
  let pageIndex: Int
  let samples: Int
  let endGranule: Int64
}

struct SeekPoint {
  let packetIndex: Int
  /// Granule position of the start of `packetIndex`.
  let startGranule: Int64
}

/// An Ogg Opus file indexed up front (headers only; the audio bytes stay in the mapped file until they are decoded).
struct OggOpusStream {
  let data: Data
  let head: OpusHead
  let pages: [OggPage]
  let packets: [OpusPacketRef]

  /// True when the file starts with an Ogg page whose first packet is OpusHead.
  static func sniff(url: URL) -> Bool {
    guard let handle = try? FileHandle(forReadingFrom: url) else { return false }
    defer { try? handle.close() }
    guard let head = try? handle.read(upToCount: 64), head.count >= 27 else { return false }
    let bytes = [UInt8](head)
    guard bytes[0] == 0x4f, bytes[1] == 0x67, bytes[2] == 0x67, bytes[3] == 0x53 else { return false }
    let bodyStart = 27 + Int(bytes[26])
    let magic = Array("OpusHead".utf8)
    guard bytes.count >= bodyStart + magic.count else { return false }
    return Array(bytes[bodyStart..<bodyStart + magic.count]) == magic
  }

  init(data: Data) throws {
    self.data = data
    let pages = try OggOpusStream.readPages(data)
    // Join lacing runs into packets: a run shorter than 255 ends a packet; 255 carries on, across pages too.
    var raw: [(parts: [Range<Int>], pageIndex: Int)] = []
    var pending: [Range<Int>] = []
    for (pageIndex, page) in pages.enumerated() {
      for segment in page.segments {
        pending.append(segment)
        if segment.count < 255 {
          raw.append((pending, pageIndex))
          pending = []
        }
      }
    }
    guard raw.count >= 2 else { throw OggFormatError() }
    let head = try OggOpusStream.parseHead(data, raw[0].parts)
    guard head.mappingFamily == 0, head.channels >= 1, head.channels <= 2 else { throw OggFormatError() }

    // Drop OpusHead and OpusTags. Empty packets carry no audio and are skipped.
    var packets: [OpusPacketRef] = []
    for item in raw.dropFirst(2) {
      guard let first = item.parts.first(where: { !$0.isEmpty }) else { continue }
      let samples = try OggOpusStream.packetSamples(data, first)
      packets.append(OpusPacketRef(parts: item.parts, pageIndex: item.pageIndex, samples: samples, endGranule: 0))
    }
    // The last packet that ends on a page gets the page granule; each earlier one on that page, the granule minus the
    // samples of the packets after it.
    var end = packets.count
    var resolved = packets
    while end > 0 {
      let pageIndex = packets[end - 1].pageIndex
      var start = end
      while start > 0 && packets[start - 1].pageIndex == pageIndex { start -= 1 }
      var granule = pages[pageIndex].granule
      for i in stride(from: end - 1, through: start, by: -1) {
        let p = packets[i]
        resolved[i] = OpusPacketRef(parts: p.parts, pageIndex: p.pageIndex, samples: p.samples, endGranule: granule)
        granule -= Int64(p.samples)
      }
      end = start
    }
    self.head = head
    self.pages = pages
    self.packets = resolved
  }

  /// The packet to start decoding from so the output reaches `fromMs`: the first packet of the page after the last page
  /// whose granule is at or before (target - 80 ms preroll). The target counts the pre-skip, which is not audio.
  func seek(fromMs: Double) -> SeekPoint {
    let target = Int64((fromMs * Double(opusRate) / 1000).rounded()) + Int64(head.preSkip)
    let wanted = target - Int64(opusPrerollSamples)
    var packetIndex = 0
    if wanted > 0 {
      var pageIndex = -1
      for (i, page) in pages.enumerated() {
        if page.granule != -1 && page.granule <= wanted {
          pageIndex = i
        } else if page.granule > wanted {
          break
        }
      }
      if pageIndex >= 0 {
        packetIndex = packets.firstIndex(where: { $0.pageIndex > pageIndex }) ?? max(packets.count - 1, 0)
      }
    }
    guard packetIndex < packets.count else { return SeekPoint(packetIndex: 0, startGranule: 0) }
    let first = packets[packetIndex]
    return SeekPoint(packetIndex: packetIndex, startGranule: first.endGranule - Int64(first.samples))
  }

  /// The bytes of one packet.
  func bytes(of packet: OpusPacketRef) -> [UInt8] {
    var out: [UInt8] = []
    for part in packet.parts { out.append(contentsOf: data[part]) }
    return out
  }

  // MARK: parsing

  private static func readPages(_ data: Data) throws -> [OggPage] {
    var pages: [OggPage] = []
    var offset = 0
    let count = data.count
    while offset < count {
      guard offset + 27 <= count else { throw OggFormatError() }
      guard data[offset] == 0x4f, data[offset + 1] == 0x67, data[offset + 2] == 0x67, data[offset + 3] == 0x53
      else { throw OggFormatError() }
      let flags = data[offset + 5]
      var granuleBits: UInt64 = 0
      for i in 0..<8 { granuleBits |= UInt64(data[offset + 6 + i]) << UInt64(8 * i) }
      let segmentCount = Int(data[offset + 26])
      let lacingEnd = offset + 27 + segmentCount
      guard lacingEnd <= count else { throw OggFormatError() }
      var segments: [Range<Int>] = []
      var cursor = lacingEnd
      for i in 0..<segmentCount {
        let length = Int(data[offset + 27 + i])
        guard cursor + length <= count else { throw OggFormatError() }
        segments.append(cursor..<cursor + length)
        cursor += length
      }
      pages.append(
        OggPage(
          continued: flags & 0x01 != 0, bos: flags & 0x02 != 0, eos: flags & 0x04 != 0,
          granule: Int64(bitPattern: granuleBits), segments: segments))
      offset = cursor
    }
    return pages
  }

  private static func parseHead(_ data: Data, _ parts: [Range<Int>]) throws -> OpusHead {
    var packet: [UInt8] = []
    for part in parts { packet.append(contentsOf: data[part]) }
    guard packet.count >= 19, Array(packet[0..<8]) == Array("OpusHead".utf8) else { throw OggFormatError() }
    return OpusHead(
      channels: Int(packet[9]), preSkip: Int(packet[10]) | Int(packet[11]) << 8, mappingFamily: Int(packet[18]))
  }

  /// 48 kHz samples in a packet, from the TOC byte (RFC 6716 section 3.1).
  private static func packetSamples(_ data: Data, _ first: Range<Int>) throws -> Int {
    let toc = Int(data[first.lowerBound])
    let config = toc >> 3
    let frameSamples: Int
    if config < 12 {
      frameSamples = [480, 960, 1920, 2880][config % 4]
    } else if config < 16 {
      frameSamples = [480, 960][config % 2]
    } else {
      frameSamples = [120, 240, 480, 960][config % 4]
    }
    switch toc & 3 {
    case 0: return frameSamples
    case 1, 2: return frameSamples * 2
    default:
      // Code 3 carries a frame count in the byte after the TOC. A lacing run is 255 bytes unless it ends the packet,
      // so a packet with two or more bytes has both in its first run.
      guard first.count >= 2 else { throw OggFormatError() }
      return frameSamples * Int(data[first.lowerBound + 1] & 0x3f)
    }
  }
}
