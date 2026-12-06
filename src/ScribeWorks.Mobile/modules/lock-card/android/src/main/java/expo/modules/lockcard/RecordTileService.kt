package expo.modules.lockcard

import android.app.PendingIntent
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService

/** The Record tile in Quick Settings: shows the state and routes each tap (TileClick). */
class RecordTileService : TileService() {
  private val handler = Handler(Looper.getMainLooper())
  private val tick = object : Runnable {
    override fun run() {
      render()
      if (recordingPhase() == Phase.RECORDING) handler.postDelayed(this, 1000)
    }
  }

  override fun onTileAdded() {
    super.onTileAdded()
    LockStartPrefs.setTileAdded(applicationContext, true)
  }

  override fun onTileRemoved() {
    super.onTileRemoved()
    LockStartPrefs.setTileAdded(applicationContext, false)
  }

  override fun onStartListening() {
    super.onStartListening()
    LockStartPrefs.setTileAdded(applicationContext, true)
    handler.removeCallbacks(tick)
    tick.run()
  }

  override fun onStopListening() {
    handler.removeCallbacks(tick)
    super.onStopListening()
  }

  override fun onClick() {
    super.onClick()
    val unlocked = LockStartPrefs.unlocked(this)
    when (
      TileClick.route(
        userUnlocked = unlocked,
        keyguardLocked = isLocked,
        enabled = LockStartPrefs.enabled(this),
        cardsEnabled = unlocked && CardSettings.cardsEnabled(this),
        phase = recordingPhase(),
      )
    ) {
      TileAction.STOP -> {
        LockStart.stopFromLockScreen(this)
        render()
      }
      TileAction.UNLOCK_ONLY -> unlockAndRun { render() }
      TileAction.UNLOCK_THEN_OPEN_SETUP -> unlockAndRun { launch(setupIntent()) }
      TileAction.UNLOCK_THEN_START -> unlockAndRun { launch(startIntent()) }
      TileAction.START -> launch(startIntent())
    }
  }

  private fun recordingPhase(): Phase? = when (RecorderController.status()["phase"]) {
    "recording" -> Phase.RECORDING
    "paused" -> Phase.PAUSED
    else -> null
  }

  private fun render() {
    val tile = qsTile ?: return
    val unlocked = LockStartPrefs.unlocked(this)
    val phase = recordingPhase()
    val elapsed = (RecorderController.status()["elapsedMs"] as? Number)?.toLong() ?: 0L
    val model = TileView.render(
      userUnlocked = unlocked,
      enabled = LockStartPrefs.enabled(this),
      cardsEnabled = unlocked && CardSettings.cardsEnabled(this),
      phase = phase,
      elapsedMs = elapsed,
    )
    tile.state = if (model.status == TileStatus.ACTIVE) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      tile.label = model.label
      tile.subtitle = model.subtitle
    } else {
      // No subtitle below API 29: an unlock message goes in the label.
      tile.label = if (model.subtitle == TileView.UNLOCK_ONCE || model.subtitle == TileView.UNLOCK_TO_RECORD) model.subtitle else model.label
    }
    tile.updateTile()
  }

  private fun startIntent() = Intent(this, StartActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

  private fun setupIntent() =
    Intent(Intent.ACTION_VIEW, Uri.parse("scribeworks://lock-screen-start"))
      .setPackage(packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

  @Suppress("DEPRECATION")
  private fun launch(intent: Intent) {
    if (Build.VERSION.SDK_INT >= 34) {
      startActivityAndCollapse(PendingIntent.getActivity(this, 0, intent, PendingIntent.FLAG_IMMUTABLE))
    } else {
      startActivityAndCollapse(intent)
    }
  }
}
