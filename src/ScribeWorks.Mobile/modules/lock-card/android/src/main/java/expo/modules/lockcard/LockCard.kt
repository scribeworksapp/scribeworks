package expo.modules.lockcard

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat

object LockCard {
  const val CHANNEL_ID = "recording"
  const val NOTIFICATION_ID = 5922

  // TODO: draw the real card: Pause/Resume, Bookmark and Stop actions, chronometer, Live Update promotion.
  fun build(context: Context, card: CardState): Notification {
    ensureChannel(context)
    return base(context, card)
      .setOngoing(true)
      .setContentIntent(openApp(context))
      .build()
  }

  /** The generic public version: "Recording" / "Paused" and the time, no buttons. SCR-560 reuses it. */
  fun buildPublic(context: Context, card: CardState): Notification {
    ensureChannel(context)
    return base(context, card).build()
  }

  private fun base(context: Context, card: CardState): NotificationCompat.Builder =
    NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setContentTitle(if (card.phase == Phase.PAUSED) "Paused" else "Recording")
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)

  private fun ensureChannel(context: Context) {
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (manager.getNotificationChannel(CHANNEL_ID) != null) return
    val channel = NotificationChannel(CHANNEL_ID, "Recording", NotificationManager.IMPORTANCE_DEFAULT)
    channel.setSound(null, null)
    channel.enableVibration(false)
    manager.createNotificationChannel(channel)
  }

  private fun openApp(context: Context): PendingIntent? {
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    return PendingIntent.getActivity(context, 0, launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE)
  }
}
