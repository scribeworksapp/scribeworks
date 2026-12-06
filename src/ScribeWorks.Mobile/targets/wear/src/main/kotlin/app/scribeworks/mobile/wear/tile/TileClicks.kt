package app.scribeworks.mobile.wear.tile

import android.content.SharedPreferences
import androidx.wear.protolayout.StateBuilders
import app.scribeworks.mobile.wear.PhoneLink
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * Acts on a Tile tap (SCR-562 C4). Each button of a rendered layout carries its own nonce; a nonce is acted on once.
 * The last 16 are kept in `prefs` so a redelivered request after process death does nothing, and so does an older
 * request that arrives after a newer one. One send, no retry (D11).
 */
class TileClicks(private val link: PhoneLink, private val prefs: SharedPreferences) {
  private val lock = Mutex()

  suspend fun handle(requestState: StateBuilders.State) {
    val values = requestState.keyToValueMapping
    val nonce = values[TileKeys.TAP]?.takeIf { it.hasStringValue() }?.stringValue
    val recordingId = values[TileKeys.REC]?.takeIf { it.hasStringValue() }?.stringValue
    handle(requestState.lastClickableId, nonce, recordingId)
  }

  suspend fun handle(clickableId: String, nonce: String?, recordingId: String?) {
    if (clickableId !in COMMANDS || nonce.isNullOrEmpty() || recordingId.isNullOrEmpty()) return
    lock.withLock {
      val seen = prefs.getString(KEY, "").orEmpty().split(SEPARATOR).filter { it.isNotEmpty() }
      if (nonce in seen) return
      // Remember it before sending: a crash between the two must not send twice on redelivery.
      prefs.edit().putString(KEY, (seen + nonce).takeLast(MAX_NONCES).joinToString(SEPARATOR)).commit()
      link.send(clickableId, recordingId)
    }
  }

  companion object {
    const val PREFS_NAME = "tile_taps"
    private const val KEY = "nonces"
    private const val SEPARATOR = ","
    private const val MAX_NONCES = 16
    private val COMMANDS = setOf("pause", "resume", "bookmark", "stop")
  }
}
