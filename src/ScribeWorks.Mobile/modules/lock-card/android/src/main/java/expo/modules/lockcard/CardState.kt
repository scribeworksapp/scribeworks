package expo.modules.lockcard

enum class Phase { RECORDING, PAUSED }

data class CardState(val phase: Phase, val elapsedMs: Long, val bookmarkCount: Int) {
  /** The chronometer's `when`: the wall-clock time the recording would have started if it never paused. */
  fun chronometerBase(nowWallMs: Long): Long = nowWallMs - elapsedMs
}
