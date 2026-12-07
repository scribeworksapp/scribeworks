import SwiftUI

/// Palette from design/brand/tokens.json, dark values: watch apps draw on black.
enum WatchColors {
  static let ink = Color(red: 0xf3 / 255, green: 0xee / 255, blue: 0xe7 / 255)
  static let inkMuted = Color(red: 0xa8 / 255, green: 0x9f / 255, blue: 0x95 / 255)
  static let signal = Color(red: 0xf0 / 255, green: 0x64 / 255, blue: 0x3f / 255)
  static let signalInk = Color(red: 0x1a / 255, green: 0x0d / 255, blue: 0x08 / 255)
  static let button = Color(red: 0x2d / 255, green: 0x28 / 255, blue: 0x25 / 255)
  static let success = Color(red: 0x4b / 255, green: 0xc0 / 255, blue: 0x8f / 255)
}
