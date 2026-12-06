import Foundation

/// The phone's heat state.
// TODO: report ProcessInfo thermal state Serious or worse, and emit thermal events.
enum Thermal {
  static func isHot() -> Bool { false }
}
