package expo.modules.lockcard

/** What a tap on the Record tile does. */
enum class TileAction { STOP, UNLOCK_ONLY, UNLOCK_THEN_OPEN_SETUP, UNLOCK_THEN_START, START }

object TileClick {
  /** [phase] is null when nothing is recording. The order matters: a running recording always stops (D1, S13). */
  fun route(userUnlocked: Boolean, keyguardLocked: Boolean, enabled: Boolean, cardsEnabled: Boolean, phase: Phase?): TileAction = when {
    phase != null -> TileAction.STOP
    !userUnlocked -> TileAction.UNLOCK_ONLY
    !cardsEnabled -> TileAction.UNLOCK_THEN_OPEN_SETUP
    !enabled && keyguardLocked -> TileAction.UNLOCK_THEN_START
    else -> TileAction.START
  }
}
