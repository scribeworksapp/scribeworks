package expo.modules.lockcard

import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.PowerManager
import android.util.Log
import androidx.core.app.ServiceCompat
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

/**
 * The dataSync foreground service that holds the service window open and runs the JS task `ScribeWorksLockedSync` (C10).
 * Every start answers startForeground first, whatever it decides, because startForegroundService obliges it. The window,
 * its events and the handshake with begin() are the controller's; this class is the Android half.
 */
class LockedSyncService : HeadlessJsTaskService(), HeldWindow {
  private var wakeLock: PowerManager.WakeLock? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    ServiceWindow.remember(this)
    val kind = StartKind.fromAction(intent?.action)
    val controller = ServiceWindow.controller
    val admission = controller.admit(kind)
    val card = when (admission) {
      is Admission.Open -> admission.card
      is Admission.Duplicate -> admission.card
      is Admission.Refuse -> admission.keep ?: CardView.SAVING
    }
    // A refused start that keeps another window's card answers startForeground with it, not ongoing, and detaches below.
    val keeping = admission is Admission.Refuse && admission.keep != null
    val spec = if (keeping) CardMapping.closing(card, 0) else CardMapping.live(card)
    try {
      ServiceCompat.startForeground(this, LockCard.NOTIFICATION_ID, CardNotifier.build(this, spec), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
    } catch (e: Exception) {
      Log.w(TAG, "startForeground refused", e)
      controller.startFailed(kind, e)
      // A duplicate start leaves the window to the service that already holds it. Every other failure stops this one.
      if (admission !is Admission.Duplicate) {
        if (admission is Admission.Open && kind == StartKind.CONTINUE) RecorderService.cancelCard(this)
        stopSelf(startId)
      }
      return START_NOT_STICKY
    }
    when (admission) {
      is Admission.Duplicate -> Unit
      is Admission.Refuse -> {
        Log.i(TAG, "Start refused: ${admission.reason}")
        val keep = admission.keep
        if (keep != null) {
          // The card another window is showing stays: detach it, then repost it swipeable.
          stopForeground(STOP_FOREGROUND_DETACH)
          CardNotifier.postClosing(this, keep, 0)
        } else {
          stopForeground(STOP_FOREGROUND_REMOVE)
        }
        stopSelf(startId)
      }
      is Admission.Open -> {
        if (controller.opened(this, kind, card)) {
          acquireWakeLock()
          // Starts the headless task.
          super.onStartCommand(intent, flags, startId)
        } else {
          stopForeground(STOP_FOREGROUND_REMOVE)
          stopSelf(startId)
        }
      }
    }
    return START_NOT_STICKY
  }

  // timeout 0: the window, not a timer, bounds the task. Allowed while the app is in front.
  override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig =
    HeadlessJsTaskConfig("ScribeWorksLockedSync", Arguments.createMap(), 0, true)

  /** Android 15+: the dataSync budget is used up. */
  override fun onTimeout(startId: Int, fgsType: Int) {
    ServiceWindow.controller.onTimeout(this)
  }

  override fun onDestroy() {
    ServiceWindow.controller.onDestroy(this)
    releaseWakeLock()
    super.onDestroy()
  }

  override fun detachForeground() = stopForeground(STOP_FOREGROUND_DETACH)

  override fun removeForeground() = stopForeground(STOP_FOREGROUND_REMOVE)

  override fun stop() = stopSelf()

  @Synchronized
  override fun releaseWakeLock() {
    wakeLock?.let { if (it.isHeld) it.release() }
    wakeLock = null
  }

  @Synchronized
  private fun acquireWakeLock() {
    if (wakeLock != null) return
    val power = getSystemService(PowerManager::class.java)
    // The timeout is a safety valve past the 6 h budget; the window releases it long before.
    wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ScribeWorks:LockedSync").apply { acquire(WAKE_LOCK_MAX_MS) }
  }

  private companion object {
    const val TAG = "LockedSync"
    const val WAKE_LOCK_MAX_MS = 7L * 60 * 60 * 1000
  }
}
