package expo.modules.lockcard

import android.app.Activity
import android.content.ComponentName
import android.content.Context
import android.service.quicksettings.TileService

/** Why a lock-screen start did or didn't start (C3). */
enum class StartOutcome {
  STARTED,
  ALREADY_RECORDING,
  NEEDS_UNLOCK,
  BEFORE_FIRST_UNLOCK,
  NO_MIC_PERMISSION,
  NOTIFICATIONS_OFF,
  NO_SPACE,
  START_FAILED,
}

/** The native start path (C3). SCR-559 reuses it for the side key and Quick Tap. */
object LockStart {
  /**
   * Runs the checks, reserves with [StartedFrom.LOCK_SCREEN], starts the service and reports the outcome.
   * [onDone] fires exactly once, on the main thread, within 6 s.
   */
  @Suppress("UNUSED_PARAMETER")
  fun begin(activity: Activity, onDone: (StartOutcome) -> Unit) {
    // TODO: replace with the real start: checks, reserve(LOCK_SCREEN), start the service, vibrate once.
    onDone(StartOutcome.START_FAILED)
  }

  /** Stops and saves the running recording (D1), then vibrates twice (D3). False when nothing was recording. */
  @Suppress("UNUSED_PARAMETER")
  fun stopFromLockScreen(context: Context): Boolean {
    // TODO: replace with the real stop and the double vibration.
    return false
  }

  /**
   * Asks the system to bind the tile so it redraws for the current phase. The system may refuse while the tile
   * isn't added, so a refusal is ignored. Call with no lock held.
   */
  fun refreshTile(context: Context) {
    try {
      TileService.requestListeningState(context, ComponentName(context, RecordTileService::class.java))
    } catch (_: RuntimeException) {
    }
  }
}
