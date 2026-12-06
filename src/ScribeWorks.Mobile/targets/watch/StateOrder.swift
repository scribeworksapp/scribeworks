import Foundation

/// C1's ordering rule, the one implementation every consumer of watch state uses.
enum StateOrder {
  /// A state more than this much older than the last applied one is taken as the new truth (the phone's clock was
  /// set backwards). A real delayed delivery is never that old: an application context holds only the latest value.
  static let clockResetMs: Int64 = 10 * 60 * 1000

  static func apply(current: WatchState?, incoming: WatchState) -> WatchState {
    guard let current else { return incoming }
    if incoming.sentAtMs > current.sentAtMs { return incoming }
    let (age, overflow) = current.sentAtMs.subtractingReportingOverflow(incoming.sentAtMs)
    if overflow || age > clockResetMs { return incoming }
    return current
  }
}

/// Connected only while the phone is reachable and a state has been applied.
func linkState(reachable: Bool, latest: WatchState?) -> LinkState {
  guard reachable, let latest else { return .notConnected }
  return .connected(latest)
}
