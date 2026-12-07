package app.scribeworks.mobile.wear.ongoing

import android.Manifest
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.os.Build
import android.os.SystemClock
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.wear.ongoing.OngoingActivity
import androidx.wear.ongoing.Status
import app.scribeworks.mobile.wear.MainActivity
import app.scribeworks.mobile.wear.R
import app.scribeworks.mobile.wear.WatchProtocol
import app.scribeworks.mobile.wear.WatchState
import app.scribeworks.mobile.wear.WearApp

/** The watch's own ongoing activity while the phone records (W9, SCR-562 D7): one notification on the recording channel. */
object OngoingRecording {
  private const val TAG = "OngoingRecording"
  private const val NOTIFICATION_ID = 1

  fun canPost(context: Context): Boolean =
    Build.VERSION.SDK_INT < 33 ||
      ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

  /** Posts or updates the activity. The caller has checked [canPost]. Never throws. */
  fun show(context: Context, state: WatchState) {
    try {
      val ongoing = ongoingStatus(state) ?: return hide(context)
      val status = buildStatus(ongoing, state)
      val open =
        PendingIntent.getActivity(
          context,
          0,
          Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
          PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
      val builder =
        NotificationCompat.Builder(context, WearApp.RECORDING_CHANNEL_ID)
          .setSmallIcon(R.drawable.ic_ongoing_mic)
          .setContentText(ongoing.text)
          .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
          .setOngoing(true)
          .setOnlyAlertOnce(true)
          .setContentIntent(open)
      OngoingActivity.Builder(context, NOTIFICATION_ID, builder)
        .setStaticIcon(R.drawable.ic_ongoing_mic)
        .setTouchIntent(open)
        .setStatus(status)
        .build()
        .apply(context)
      NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, builder.build())
    } catch (e: RuntimeException) {
      Log.w(TAG, "Could not post the ongoing activity", e)
    }
  }

  fun hide(context: Context) {
    try {
      NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
    } catch (e: RuntimeException) {
      Log.w(TAG, "Could not remove the ongoing activity", e)
    }
  }

  private fun buildStatus(ongoing: OngoingStatus, state: WatchState): Status {
    val builder = Status.Builder()
    val nowWall = System.currentTimeMillis()
    if (ongoing.timerWallBaseMs == null) {
      builder.addTemplate("#text#").addPart("text", Status.TextPart(ongoing.text))
    } else {
      builder
        .addTemplate("${ongoing.text} · #time#")
        .addPart(
          "time",
          Status.StopwatchPart(elapsedRealtimeBase(clampedWallBase(state.sentAtMs, state.elapsedMs, nowWall), nowWall, SystemClock.elapsedRealtime())),
        )
    }
    return builder.build()
  }
}

/** The last applied state, in SharedPreferences `watch_state`, as the raw C1 bytes. */
class PrefsLastStateStore(private val prefs: SharedPreferences) : LastStateStore {
  override fun load(): WatchState? =
    prefs.getString(KEY, null)?.let { WatchProtocol.decodeState(it.toByteArray(Charsets.UTF_8)) }

  override fun save(state: WatchState) {
    prefs.edit().putString(KEY, String(WatchProtocol.encodeState(state), Charsets.UTF_8)).apply()
  }

  companion object {
    const val NAME = "watch_state"
    private const val KEY = "last"
  }
}
