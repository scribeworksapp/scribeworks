package expo.modules.lockcard

import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.IBinder
import android.util.Log
import androidx.core.app.ServiceCompat
import expo.modules.lockcard.watch.WatchLink

/**
 * Hosts the recording in the foreground (type microphone). The card's buttons arrive here as intents and work with
 * no JS running; the recording itself is owned by [RecorderController].
 */
class RecorderService : Service() {
  companion object {
    const val ACTION_START = "expo.modules.lockcard.START"
    const val ACTION_PAUSE = "expo.modules.lockcard.PAUSE"
    const val ACTION_RESUME = "expo.modules.lockcard.RESUME"
    const val ACTION_BOOKMARK = "expo.modules.lockcard.BOOKMARK"
    const val ACTION_STOP = "expo.modules.lockcard.STOP"
    const val ACTION_DISCARD = "expo.modules.lockcard.DISCARD"
    /** The recording id a watch command was sent for; the recorder applies the action only to that recording. */
    const val EXTRA_RECORDING_ID = "expo.modules.lockcard.RECORDING_ID"
    const val CONTINUE_AFTER_STOP = "expo.modules.lockcard.CONTINUE_AFTER_STOP"
    private const val LOCKED_SYNC_SERVICE = "expo.modules.lockcard.LockedSyncService"

    @Volatile var instance: RecorderService? = null

    fun cancelCard(context: Context) {
      context.getSystemService(NotificationManager::class.java).cancel(LockCard.NOTIFICATION_ID)
    }
  }

  override fun onCreate() {
    super.onCreate()
    instance = this
    WatchLink.attach(this)
  }

  override fun onDestroy() {
    if (instance === this) instance = null
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    // Set by a watch command only; the card's buttons send none.
    val expectedId = intent?.getStringExtra(EXTRA_RECORDING_ID)
    when (intent?.action) {
      ACTION_START -> start()
      ACTION_PAUSE -> RecorderController.pause(this, expectedId)
      ACTION_RESUME -> RecorderController.resume(this, expectedId)
      ACTION_BOOKMARK -> RecorderController.bookmark(this, expectedId)
      // A command for another recording stops nothing and must not end the service under the one that is running.
      ACTION_STOP -> if (RecorderController.stop(this, expectedId) == null && !RecorderController.recording) stopSelf()
      ACTION_DISCARD -> RecorderController.discard(this)
    }
    // A watch command that found nothing to act on leaves no idle service behind.
    if (expectedId != null && !RecorderController.active) stopSelf()
    return START_NOT_STICKY
  }

  private fun start() {
    // startForegroundService() obliges a startForeground() call whatever happens next.
    val live = RecorderController.reserved
    val card = RecorderController.cardState() ?: CardState(Phase.RECORDING, 0, 0)
    try {
      ServiceCompat.startForeground(
        this,
        LockCard.NOTIFICATION_ID,
        LockCard.build(this, card),
        ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE,
      )
    } catch (e: Exception) {
      RecorderController.startFailed(this, e)
      return
    }
    if (!live) {
      // No live reservation (late START after a timeout or discard): start nothing. A recording already running stays.
      if (!RecorderController.recording) dismiss()
      return
    }
    try {
      RecorderController.begin(this)
    } catch (e: Exception) {
      RecorderController.startFailed(this, e)
    }
  }

  /** Stop: keep the notification, hand it to LockedSyncService when that class exists, else remove it. */
  fun afterStop() {
    stopForeground(STOP_FOREGROUND_DETACH)
    val handedOver = HandOver.run(
      start = { startForegroundService(Intent(this, Class.forName(LOCKED_SYNC_SERVICE)).setAction(CONTINUE_AFTER_STOP)) },
      onRefused = { Log.w("LockCard", "The sync service did not start; removing the card", it) },
    )
    if (!handedOver) cancelCard(this)
    stopSelf()
  }

  /** Discard or a failed start: remove the card and the foreground state without handing over. */
  fun dismiss() {
    stopForeground(STOP_FOREGROUND_REMOVE)
    cancelCard(this)
    stopSelf()
  }
}
