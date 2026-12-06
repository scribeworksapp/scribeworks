package expo.modules.lockcard

import android.app.Notification
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import androidx.core.app.ServiceCompat
import com.facebook.react.HeadlessJsTaskService

/**
 * RecorderService hands the card to this class at Stop (CONTINUE_AFTER_STOP) with startForegroundService, which obliges a
 * startForeground call within seconds. Until the real window exists, the shell takes the card over for a moment and
 * lets it go, so Stop neither crashes nor leaves the detached card behind.
 * TODO: replaced by the dataSync window that runs the headless JS task.
 */
class LockedSyncService : HeadlessJsTaskService() {
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    // Whatever the intent, startForegroundService was used: answer it first.
    ServiceCompat.startForeground(this, LockCard.NOTIFICATION_ID, savingCard(), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
    if (intent?.action == RecorderService.CONTINUE_AFTER_STOP) {
      stopForeground(STOP_FOREGROUND_REMOVE)
      RecorderService.cancelCard(this)
    }
    stopSelf(startId)
    return START_NOT_STICKY
  }

  private fun savingCard(): Notification {
    LockCard.ensureChannel(this)
    val builder = Notification.Builder(this, LockCard.CHANNEL_ID)
      .setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setContentTitle("ScribeWorks")
      .setContentText("Saving…")
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setOngoing(true)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
    return builder.build()
  }
}
