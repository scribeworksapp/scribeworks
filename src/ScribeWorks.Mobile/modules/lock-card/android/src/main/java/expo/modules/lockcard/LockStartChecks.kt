package expo.modules.lockcard

/** The checks a lock-screen start runs before it reserves a recording (D12 for the space rule). */
object LockStartChecks {
  /** A locked start refuses under this much usable space in `filesDir`. */
  const val MIN_FREE_BYTES = 200_000_000L

  /** The first failing outcome, in the order below, or null when every check passes. */
  fun firstFailure(
    userUnlocked: Boolean,
    active: Boolean,
    enabled: Boolean,
    keyguardLocked: Boolean,
    micGranted: Boolean,
    notificationsEnabled: Boolean,
    freeBytes: Long,
  ): StartOutcome? = when {
    !userUnlocked -> StartOutcome.BEFORE_FIRST_UNLOCK
    active -> StartOutcome.ALREADY_RECORDING
    // The tile normally unlocks first when the setting is off, so this is the guard.
    !enabled && keyguardLocked -> StartOutcome.NEEDS_UNLOCK
    !micGranted -> StartOutcome.NO_MIC_PERMISSION
    !notificationsEnabled -> StartOutcome.NOTIFICATIONS_OFF
    freeBytes < MIN_FREE_BYTES -> StartOutcome.NO_SPACE
    else -> null
  }
}
