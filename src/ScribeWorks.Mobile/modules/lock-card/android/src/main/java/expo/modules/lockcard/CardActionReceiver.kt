package expo.modules.lockcard

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/** The waiting card's button. A tap on a notification may start a foreground service, so this starts the window, then tells JS. */
class CardActionReceiver : BroadcastReceiver() {
  companion object {
    const val EXTRA_ID = "id"
  }

  override fun onReceive(context: Context, intent: Intent) {
    CardActions.handle(
      id = intent.getStringExtra(EXTRA_ID),
      startWindow = {
        context.startForegroundService(Intent(context, LockedSyncService::class.java).setAction(StartKind.ACTION_RESUME))
      },
      log = { message, error -> Log.w("LockedSync", message, error) },
    )
  }
}
