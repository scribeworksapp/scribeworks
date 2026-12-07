package expo.modules.lockcard

/** What the Record app-list entry can do, as plain lambdas so the JVM tests pass fakes. */
class RecordEntryPorts(
  /** Stops and saves the running recording (two vibrations). */
  val stop: () -> Unit,
  /** Asks Android to dismiss the keyguard. Exactly one of the two callbacks fires. */
  val dismissKeyguard: (onDismissed: () -> Unit, onFailed: () -> Unit) -> Unit,
  /** Starts a recording; [onDone] fires once the start has reported. */
  val begin: (onDone: () -> Unit) -> Unit,
  /** Opens the setup page. False when no activity could be found for it. */
  val openSetup: () -> Boolean,
  val finish: () -> Unit,
)

/** Maps the tile's route to what opening the Record entry does (D15). One instance per StartActivity process. */
class RecordEntryFlow {
  private var pending = false

  /**
   * Runs [run] unless a start or a keyguard dismissal is still pending. Returns false when it was busy: a second
   * `begin` would only report ALREADY_RECORDING, and a second dismissal would replace the first.
   */
  fun launch(action: TileAction, ports: RecordEntryPorts): Boolean {
    if (pending) return false
    pending = true
    run(
      action,
      RecordEntryPorts(
        stop = ports.stop,
        dismissKeyguard = ports.dismissKeyguard,
        begin = ports.begin,
        openSetup = ports.openSetup,
        finish = {
          pending = false
          ports.finish()
        },
      ),
    )
    return true
  }

  companion object {
    fun run(action: TileAction, ports: RecordEntryPorts) {
      when (action) {
        TileAction.STOP -> {
          ports.stop()
          ports.finish()
        }
        TileAction.UNLOCK_ONLY -> ports.finish()
        TileAction.UNLOCK_THEN_START -> ports.dismissKeyguard(
          { ports.begin { ports.finish() } },
          { ports.finish() },
        )
        TileAction.UNLOCK_THEN_OPEN_SETUP -> ports.dismissKeyguard(
          {
            ports.openSetup()
            ports.finish()
          },
          { ports.finish() },
        )
        TileAction.START -> ports.begin { ports.finish() }
      }
    }

    /** The recorder's status map to the phase the tile routes on; null when nothing is recording. */
    fun phaseOf(status: Map<String, Any?>): Phase? = when (status["phase"]) {
      "recording" -> Phase.RECORDING
      "paused" -> Phase.PAUSED
      else -> null
    }
  }
}
