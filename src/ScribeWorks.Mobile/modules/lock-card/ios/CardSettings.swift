import Foundation

/// Whether the system lets the app show its lock-screen card.
// TODO: read ActivityAuthorizationInfo and open the app's settings page.
enum CardSettings {
  static func allowed() async -> Bool { false }
  static func open() {}
}
