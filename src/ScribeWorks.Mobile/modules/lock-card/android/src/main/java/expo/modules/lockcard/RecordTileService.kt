package expo.modules.lockcard

import android.service.quicksettings.Tile
import android.service.quicksettings.TileService

/** The Record tile in Quick Settings. */
class RecordTileService : TileService() {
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
    // TODO: replace with the real states (Record, Recording and the time, Unlock to record) and the click.
    qsTile?.apply {
      label = "Record"
      state = Tile.STATE_INACTIVE
      updateTile()
    }
  }
}
