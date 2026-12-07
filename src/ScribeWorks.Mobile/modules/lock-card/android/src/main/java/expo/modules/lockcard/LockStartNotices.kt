package expo.modules.lockcard

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.Log

/** The notices a refused lock-screen start posts (S11, S12, S15). They never name a recording. */
object LockStartNotices {
  const val CHANNEL_ID = "scribeworks.lockstart"
  const val NOTIFICATION_ID = 7441
  const val OPEN_URL = "scribeworks://lock-screen-start"

  /** The notice text, or null when the outcome needs none. Pure, so it is tested. */
  fun text(outcome: StartOutcome): String? = when (outcome) {
    StartOutcome.START_FAILED -> "Couldn't start recording. Another app or a call is using the microphone."
    StartOutcome.NO_MIC_PERMISSION -> "ScribeWorks can't use the microphone. Open the app to allow it."
    StartOutcome.NO_SPACE -> "Not enough space to record."
    StartOutcome.NOTIFICATIONS_OFF,
    StartOutcome.STARTED,
    StartOutcome.ALREADY_RECORDING,
    StartOutcome.NEEDS_UNLOCK,
    StartOutcome.BEFORE_FIRST_UNLOCK -> null
  }

  fun post(context: Context, outcome: StartOutcome) {
    if (outcome == StartOutcome.NOTIFICATIONS_OFF) {
      // Nothing can be posted; the tile shows "Unlock to record".
      Log.i("LockStart", "Start refused: notifications are off")
      return
    }
    val text = text(outcome) ?: return
    val manager = context.getSystemService(NotificationManager::class.java) ?: return
    if (manager.getNotificationChannel(CHANNEL_ID) == null) {
      manager.createNotificationChannel(NotificationChannel(CHANNEL_ID, "Lock screen start", NotificationManager.IMPORTANCE_DEFAULT))
    }
    val builder = android.app.Notification.Builder(context, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setContentText(text)
      .setVisibility(android.app.Notification.VISIBILITY_PUBLIC)
      .setAutoCancel(true)
    if (outcome == StartOutcome.NO_MIC_PERMISSION) {
      val open = Intent(Intent.ACTION_VIEW, Uri.parse(OPEN_URL)).setPackage(context.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      builder.setContentIntent(PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE))
    }
    try {
      manager.notify(NOTIFICATION_ID, builder.build())
    } catch (e: SecurityException) {
      Log.i("LockStart", "Start notice not posted: ${e.message}")
    }
  }
}
