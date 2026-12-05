package expo.modules.backgroundcopy

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import androidx.core.app.NotificationCompat
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

// A connectedDevice foreground service that runs the JS task "ScribeWorksBackgroundCopy". The task ends the service when
// the copy is done (HeadlessJsTaskService also stops itself when the task finishes).
class BackgroundCopyService : HeadlessJsTaskService() {
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val device = intent?.getStringExtra(EXTRA_DEVICE) ?: "your recorder"
    val notification = buildNotification(this, "Copying from $device…", 0, 0)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE)
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
    return super.onStartCommand(intent, flags, startId)
  }

  // timeout 0: the JS side bounds the copy itself.
  override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig =
    HeadlessJsTaskConfig("ScribeWorksBackgroundCopy", Arguments.createMap(), 0, true)

  companion object {
    const val EXTRA_DEVICE = "device"
    const val NOTIFICATION_ID = 5921
    private const val CHANNEL_ID = "background_copy"

    fun buildNotification(context: Context, text: String, done: Int, total: Int): Notification {
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        manager.createNotificationChannel(
          NotificationChannel(CHANNEL_ID, "Copying from recorders", NotificationManager.IMPORTANCE_LOW)
        )
      }
      val builder = NotificationCompat.Builder(context, CHANNEL_ID)
        .setSmallIcon(android.R.drawable.stat_sys_data_bluetooth)
        .setContentTitle("ScribeWorks")
        .setContentText(text)
        .setOngoing(true)
        .setOnlyAlertOnce(true)
      if (total > 0) builder.setProgress(total, done.coerceIn(0, total), false)
      return builder.build()
    }
  }
}
