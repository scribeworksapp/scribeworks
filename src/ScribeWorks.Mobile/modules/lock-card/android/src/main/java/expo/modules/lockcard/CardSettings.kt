package expo.modules.lockcard

import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat

/**
 * Whether the lock-screen card can be shown, and where to change that. [cardsEnabled] is the one rule: SCR-556's
 * `cardsEnabled` and C1's `cardAllowed` both call it.
 */
object CardSettings {
  fun cardsEnabled(context: Context): Boolean {
    val manager = NotificationManagerCompat.from(context)
    // The channel exists once SCR-556's card has been shown; before that nothing is blocked.
    return cardsEnabled(manager.areNotificationsEnabled(), manager.getNotificationChannel(LockCard.CHANNEL_ID)?.importance)
  }

  /** The rule itself: notifications on, and the recording channel (when it exists) not switched off. */
  internal fun cardsEnabled(notificationsEnabled: Boolean, channelImportance: Int?): Boolean =
    notificationsEnabled && channelImportance != IMPORTANCE_NONE

  // NotificationManager.IMPORTANCE_NONE, inlined so the rule runs in JVM tests.
  private const val IMPORTANCE_NONE = 0

  fun cardAllowed(context: Context): Boolean = cardsEnabled(context)

  /** The recording channel's settings screen (O+), else the app's notification settings. */
  fun openCardSettings(context: Context) {
    val intent = Intent(
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS
      else Settings.ACTION_APP_NOTIFICATION_SETTINGS
    )
      .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) intent.putExtra(Settings.EXTRA_CHANNEL_ID, LockCard.CHANNEL_ID)
    context.startActivity(intent)
  }
}
