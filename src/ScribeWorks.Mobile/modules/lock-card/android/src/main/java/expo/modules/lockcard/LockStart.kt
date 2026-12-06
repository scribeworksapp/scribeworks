package expo.modules.lockcard

import android.Manifest
import android.app.Activity
import android.app.KeyguardManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
import android.service.quicksettings.TileService
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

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

/** What [LockStart.begin] needs from the outside. The real ones are in [LockStart.begin]; tests pass fakes. */
internal class StartPorts(
  val check: () -> StartOutcome?,
  val reserve: () -> StartHandshake,
  val startService: () -> Unit,
  val startFailed: (Throwable, StartHandshake) -> Unit,
  val vibrate: () -> Unit,
  /** Runs work off the main thread. */
  val background: (() -> Unit) -> Unit,
  /** Posts work to the main thread. */
  val main: (() -> Unit) -> Unit,
  /** Runs the work on the main thread after the delay. */
  val mainAfter: (Long, () -> Unit) -> Unit,
  val awaitMs: Long = LockStart.AWAIT_MS,
  val deadlineMs: Long = LockStart.DEADLINE_MS,
)

/** The native start path (C3). SCR-559 reuses it for the side key and Quick Tap. */
object LockStart {
  internal const val AWAIT_MS = 5_000L
  internal const val DEADLINE_MS = 6_000L

  private val worker: ExecutorService = Executors.newSingleThreadExecutor()
  private val handler = Handler(Looper.getMainLooper())

  /**
   * Runs the checks, reserves with [StartedFrom.LOCK_SCREEN], starts the service while [activity] is visible and
   * reports the outcome.
   *
   * Handshake rules:
   * - [onDone] fires exactly once, on the main thread, within 6 s. A result that arrives after that (the service
   *   finishing late, the deadline firing after a success) is ignored.
   * - If the activity is destroyed first, [onDone] still fires; the caller ignores it once it is finishing.
   * - A service start that lands after a timeout does nothing: `RecorderService.start()` finds no live reservation.
   * - A second `begin` while one is pending gets [StartOutcome.ALREADY_RECORDING], because the reservation makes
   *   `active` true.
   */
  fun begin(activity: Activity, onDone: (StartOutcome) -> Unit) {
    val context = activity.applicationContext
    begin(
      StartPorts(
        check = { realCheck(context) },
        reserve = { RecorderController.reserve(StartedFrom.LOCK_SCREEN) },
        startService = {
          context.startForegroundService(Intent(context, RecorderService::class.java).setAction(RecorderService.ACTION_START))
        },
        startFailed = { e, handshake -> RecorderController.startFailed(context, e, handshake) },
        vibrate = { Haptics.start(context) },
        background = { worker.execute(it) },
        main = { handler.post(it) },
        mainAfter = { delay, work -> handler.postDelayed(work, delay) },
      ),
      onDone,
    )
  }

  internal fun begin(ports: StartPorts, onDone: (StartOutcome) -> Unit) {
    val fired = AtomicBoolean(false)
    // One gate for the whole settlement: only the winner runs its side effect and reports. Late results do nothing.
    fun settle(outcome: StartOutcome, sideEffect: () -> Unit = {}) {
      if (!fired.compareAndSet(false, true)) return
      sideEffect()
      ports.main { onDone(outcome) }
    }

    ports.check()?.let { return settle(it) }
    val handshake = try {
      ports.reserve()
    } catch (e: IllegalStateException) {
      return settle(StartOutcome.ALREADY_RECORDING)
    }
    // The service starts here, on the main thread, while the activity is visible (Android 14+ needs that).
    try {
      ports.startService()
    } catch (e: Exception) {
      return settle(StartOutcome.START_FAILED) { ports.startFailed(e, handshake) }
    }
    // The deadline covers an await that hangs. Whichever result comes second is ignored.
    ports.mainAfter(ports.deadlineMs) {
      settle(StartOutcome.START_FAILED) { ports.startFailed(IllegalStateException("The recorder did not start in time"), handshake) }
    }
    ports.background {
      try {
        handshake.await(ports.awaitMs)
        ports.vibrate()
        ports.main { onDone(StartOutcome.STARTED) }
      } catch (e: Exception) {
        settle(StartOutcome.START_FAILED) { ports.startFailed(e, handshake) }
      }
    }
  }

  private fun realCheck(context: Context): StartOutcome? {
    val unlocked = LockStartPrefs.unlocked(context)
    return LockStartChecks.firstFailure(
      userUnlocked = unlocked,
      active = RecorderController.active,
      enabled = LockStartPrefs.enabled(context),
      keyguardLocked = context.getSystemService(KeyguardManager::class.java)?.isKeyguardLocked ?: false,
      micGranted = context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED,
      notificationsEnabled = CardSettings.cardsEnabled(context),
      freeBytes = context.filesDir.usableSpace,
    )
  }

  /** Stops and saves the running recording (D1), then vibrates twice (D3). False when nothing was recording. */
  fun stopFromLockScreen(context: Context): Boolean =
    stopFromLockScreen({ RecorderController.stop(context) }, { Haptics.stop(context) })

  internal fun stopFromLockScreen(stop: () -> PendingStop?, vibrate: () -> Unit): Boolean {
    stop() ?: return false
    vibrate()
    return true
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
