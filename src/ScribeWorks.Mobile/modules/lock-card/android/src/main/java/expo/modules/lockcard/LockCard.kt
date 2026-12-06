package expo.modules.lockcard

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import android.os.Build

object LockCard {
  const val CHANNEL_ID = "recording"
  const val NOTIFICATION_ID = 5922

  private const val REQUEST_PAUSE_RESUME = 1
  private const val REQUEST_BOOKMARK = 2
  private const val REQUEST_STOP = 3

  /** The card: generic text only, VISIBILITY_PUBLIC, buttons that work while locked, promoted on Android 16+. */
  fun build(context: Context, card: CardState): Notification {
    ensureChannel(context)
    val paused = card.phase == Phase.PAUSED
    val builder = base(context, card)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .addAction(
        action(
          context,
          if (paused) "Resume" else "Pause",
          if (paused) RecorderService.ACTION_RESUME else RecorderService.ACTION_PAUSE,
          REQUEST_PAUSE_RESUME,
          if (paused) android.R.drawable.ic_media_play else android.R.drawable.ic_media_pause,
        ),
      )
      .addAction(action(context, "Bookmark", RecorderService.ACTION_BOOKMARK, REQUEST_BOOKMARK, android.R.drawable.star_off))
      .addAction(action(context, "Stop", RecorderService.ACTION_STOP, REQUEST_STOP, android.R.drawable.ic_delete))
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
    openApp(context)?.let { builder.setContentIntent(it) }
    if (Build.VERSION.SDK_INT >= 36) builder.setRequestPromotedOngoing(true)
    return builder.build()
  }

  /** The generic public version: "Recording" / "Paused" and the time, no buttons. SCR-560 reuses it. */
  fun buildPublic(context: Context, card: CardState): Notification {
    ensureChannel(context)
    return base(context, card).build()
  }

  /** Reposts the card for a new state (pause, resume, bookmark). */
  fun update(context: Context, card: CardState) {
    context.getSystemService(NotificationManager::class.java).notify(NOTIFICATION_ID, build(context, card))
  }

  private fun base(context: Context, card: CardState): Notification.Builder {
    val paused = card.phase == Phase.PAUSED
    val builder = Notification.Builder(context, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setContentTitle(CardText.title(card))
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setUsesChronometer(!paused)
      .setShowWhen(!paused)
    if (!paused) builder.setWhen(card.chronometerBase(System.currentTimeMillis()))
    CardText.text(card)?.let { builder.setContentText(it) }
    return builder
  }

  private fun action(context: Context, title: String, action: String, requestCode: Int, icon: Int): Notification.Action {
    val intent = Intent(context, RecorderService::class.java).setAction(action)
    val pending = PendingIntent.getService(context, requestCode, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    val builder = Notification.Action.Builder(Icon.createWithResource("android", icon), title, pending)
    // Without this the buttons need an unlock on a secure lock screen (API 31+).
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) builder.setAuthenticationRequired(false)
    return builder.build()
  }

  internal fun ensureChannel(context: Context) {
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
