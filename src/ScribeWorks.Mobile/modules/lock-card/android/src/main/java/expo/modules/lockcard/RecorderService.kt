package expo.modules.lockcard

import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.IBinder
import androidx.core.app.ServiceCompat

class RecorderService : Service() {
  companion object {
    const val ACTION_START = "expo.modules.lockcard.START"
    const val ACTION_PAUSE = "expo.modules.lockcard.PAUSE"
    const val ACTION_RESUME = "expo.modules.lockcard.RESUME"
    const val ACTION_BOOKMARK = "expo.modules.lockcard.BOOKMARK"
    const val ACTION_STOP = "expo.modules.lockcard.STOP"
    const val ACTION_DISCARD = "expo.modules.lockcard.DISCARD"
    private const val LOCKED_SYNC_SERVICE = "expo.modules.lockcard.LockedSyncService"
    private const val CONTINUE_AFTER_STOP = "expo.modules.lockcard.CONTINUE_AFTER_STOP"
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_START -> start()
      ACTION_PAUSE -> Unit // TODO: pause the MediaRecorder and repost the card as Paused.
      ACTION_RESUME -> Unit // TODO: resume the MediaRecorder and repost the card.
      ACTION_BOOKMARK -> Unit // TODO: record the mark at the current elapsed time.
      ACTION_STOP -> stop()
      ACTION_DISCARD -> stop()
    }
    return START_NOT_STICKY
  }

  private fun start() {
    // TODO: create and start a MediaRecorder (AAC .m4a, mono, 16 kHz, 64 kbps) and keep the real state.
    val card = CardState(Phase.RECORDING, 0, 0)
    ServiceCompat.startForeground(
      this,
      LockCard.NOTIFICATION_ID,
      LockCard.build(this, card),
      ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE,
    )
  }

  private fun stop() {
    // TODO: stop the recorder, append the PendingStop, emit onStopped, then call afterStop().
    afterStop()
    stopSelf()
  }

  /** The seam SCR-560 plugs into: keep the notification, hand it to LockedSyncService when that class exists. */
  private fun afterStop() {
    stopForeground(STOP_FOREGROUND_DETACH)
    val handedOver = try {
      val intent = Intent(this, Class.forName(LOCKED_SYNC_SERVICE)).setAction(CONTINUE_AFTER_STOP)
      startForegroundService(intent)
      true
    } catch (e: ClassNotFoundException) {
      false
    }
    if (!handedOver) {
      getSystemService(android.app.NotificationManager::class.java).cancel(LockCard.NOTIFICATION_ID)
    }
  }
}
