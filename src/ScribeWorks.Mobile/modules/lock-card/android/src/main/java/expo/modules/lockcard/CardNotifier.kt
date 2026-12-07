package expo.modules.lockcard

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import android.os.Build

/**
 * Draws the sync card on SCR-556's channel and notification id. It does not reuse LockCard.build, which is the recording
 * card with its Pause, Bookmark and Stop buttons. The words come from JS; [CardMapping] only places them.
 */
object CardNotifier {
  private const val REQUEST_ACTION = 11

  /** The card for [spec]: public on the lock screen like SCR-556's (JS's words are generic, D3), silent, no full-screen intent. */
  fun build(context: Context, spec: NotificationSpec): Notification {
    LockCard.ensureChannel(context)
    val builder = Notification.Builder(context, LockCard.CHANNEL_ID)
      .setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setContentTitle(spec.title)
      .setContentText(spec.text)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setOngoing(spec.ongoing)
      .setOnlyAlertOnce(true)
      .setAutoCancel(false)
    spec.progressPercent?.let { builder.setProgress(100, it, false) }
    if (spec.timeoutAfterMs > 0) builder.setTimeoutAfter(spec.timeoutAfterMs)
    val id = spec.actionId
    val label = spec.actionLabel
    if (id != null && label != null) builder.addAction(action(context, id, label))
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
    openApp(context)?.let { builder.setContentIntent(it) }
    return builder.build()
  }

  /** Reposts the open window's card on the same id. */
  fun update(context: Context, card: CardView) = notify(context, CardMapping.live(card))

  /** Posts the card a closed window leaves behind: not ongoing, swipeable, removed after [lingerMs] when above 0. */
  fun postClosing(context: Context, card: CardView, lingerMs: Long) = notify(context, CardMapping.closing(card, lingerMs))

  fun cancel(context: Context) = RecorderService.cancelCard(context)

  private fun notify(context: Context, spec: NotificationSpec) {
    context.getSystemService(NotificationManager::class.java).notify(LockCard.NOTIFICATION_ID, build(context, spec))
  }

  private fun action(context: Context, id: String, label: String): Notification.Action {
    val intent = Intent(context, CardActionReceiver::class.java).putExtra(CardActionReceiver.EXTRA_ID, id)
    val pending = PendingIntent.getBroadcast(context, REQUEST_ACTION, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    val builder = Notification.Action.Builder(Icon.createWithResource("android", android.R.drawable.ic_popup_sync), label, pending)
    // Without this the button needs an unlock on a secure lock screen (API 31+).
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) builder.setAuthenticationRequired(false)
    return builder.build()
  }

  private fun openApp(context: Context): PendingIntent? {
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    return PendingIntent.getActivity(context, 0, launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE)
  }
}
