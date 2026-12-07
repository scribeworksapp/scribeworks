package expo.modules.lockcard

/** What the Record tile shows. Kept free of Android types so it runs on the JVM. */
enum class TileStatus { ACTIVE, INACTIVE }

data class TileModel(val status: TileStatus, val label: String, val subtitle: String)

/** The tile's state, label and subtitle (L1, L3, S9, S10, S14). */
object TileView {
  const val IDLE_LABEL = "Record"
  const val APP_NAME = "ScribeWorks"
  const val UNLOCK_ONCE = "Unlock once to record"
  const val UNLOCK_TO_RECORD = "Unlock to record"
  const val TAP_TO_STOP = "$APP_NAME · Tap to stop"

  /** [phase] is null when nothing is recording. */
  fun render(userUnlocked: Boolean, enabled: Boolean, cardsEnabled: Boolean, phase: Phase?, elapsedMs: Long): TileModel {
    // Nothing can be read before the first unlock, so this wins over everything.
    if (!userUnlocked) return TileModel(TileStatus.INACTIVE, IDLE_LABEL, UNLOCK_ONCE)
    return when {
      phase == Phase.RECORDING -> TileModel(TileStatus.ACTIVE, "Recording ${CardText.formatClock(elapsedMs)}", TAP_TO_STOP)
      phase == Phase.PAUSED -> TileModel(TileStatus.ACTIVE, "Paused ${CardText.formatClock(elapsedMs)}", TAP_TO_STOP)
      !enabled || !cardsEnabled -> TileModel(TileStatus.INACTIVE, IDLE_LABEL, UNLOCK_TO_RECORD)
      else -> TileModel(TileStatus.INACTIVE, IDLE_LABEL, APP_NAME)
    }
  }
}
