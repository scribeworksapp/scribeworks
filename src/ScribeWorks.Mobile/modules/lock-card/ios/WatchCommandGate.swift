import Foundation

/// C2's rules for a command that arrives from a watch: a known command, within 5 s of the phone's clock either way,
/// and not one of the last 64 ids already acted on. Pure Foundation, thread-safe (WatchConnectivity calls on its own
/// queue). Whether the command's recording id is the running one is checked by the recorder under its own lock
/// (`matches`), in the step that applies the action.
final class WatchCommandGate {
  static let commands: Set<String> = ["pause", "resume", "bookmark", "stop"]
  static let windowMs: Int64 = 5_000

  private let capacity: Int
  private let lock = NSLock()
  private var seen: [String] = []

  init(capacity: Int = 64) {
    self.capacity = capacity
  }

  /// The command to act on, or nil when it is malformed, unknown, stale or a duplicate. Remembers the id of an
  /// accepted command only.
  func accept(_ data: Data, nowMs: Int) -> WatchCommand? {
    guard let command = WatchProtocol.decodeCommand(data),
      Self.commands.contains(command.command),
      abs(Int64(nowMs) - command.sentAtMs) <= Self.windowMs
    else { return nil }
    lock.lock()
    defer { lock.unlock() }
    guard !seen.contains(command.id) else { return nil }
    seen.append(command.id)
    if seen.count > capacity { seen.removeFirst(seen.count - capacity) }
    return command
  }

  /// A command carries `expected` (nil for the card's buttons, which send none). It applies only to the running
  /// recording; nothing applies when idle.
  static func matches(expected: String?, running: String?) -> Bool {
    guard let expected else { return true }
    return running != nil && expected == running
  }
}
