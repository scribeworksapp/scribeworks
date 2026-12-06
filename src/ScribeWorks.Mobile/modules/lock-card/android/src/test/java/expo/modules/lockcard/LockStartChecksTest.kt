package expo.modules.lockcard

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class LockStartChecksTest {
  private val enoughSpace = LockStartChecks.MIN_FREE_BYTES

  // Every argument fails by default, so a test passes only the checks it wants to pass.
  private fun check(
    userUnlocked: Boolean = false,
    active: Boolean = true,
    enabled: Boolean = false,
    keyguardLocked: Boolean = true,
    micGranted: Boolean = false,
    notificationsEnabled: Boolean = false,
    freeBytes: Long = 0,
  ) = LockStartChecks.firstFailure(userUnlocked, active, enabled, keyguardLocked, micGranted, notificationsEnabled, freeBytes)

  @Test
  fun `LockStartChecks_Order before first unlock wins over everything`() {
    assertEquals(StartOutcome.BEFORE_FIRST_UNLOCK, check())
  }

  @Test
  fun `LockStartChecks_Order already recording wins over the ones after it`() {
    assertEquals(StartOutcome.ALREADY_RECORDING, check(userUnlocked = true))
  }

  @Test
  fun `LockStartChecks_Order needs unlock wins over mic, notifications and space`() {
    assertEquals(StartOutcome.NEEDS_UNLOCK, check(userUnlocked = true, active = false))
  }

  @Test
  fun `LockStartChecks_Order setting off on an unlocked phone is not a refusal`() {
    assertEquals(
      StartOutcome.NO_MIC_PERMISSION,
      check(userUnlocked = true, active = false, enabled = false, keyguardLocked = false),
    )
  }

  @Test
  fun `LockStartChecks_Order no mic permission wins over notifications and space`() {
    assertEquals(StartOutcome.NO_MIC_PERMISSION, check(userUnlocked = true, active = false, enabled = true))
  }

  @Test
  fun `LockStartChecks_Order notifications off wins over space`() {
    assertEquals(
      StartOutcome.NOTIFICATIONS_OFF,
      check(userUnlocked = true, active = false, enabled = true, micGranted = true),
    )
  }

  @Test
  fun `LockStartChecks_Order no space comes last`() {
    assertEquals(
      StartOutcome.NO_SPACE,
      check(userUnlocked = true, active = false, enabled = true, micGranted = true, notificationsEnabled = true, freeBytes = enoughSpace - 1),
    )
  }

  @Test
  fun `LockStartChecks_AllPass_ReturnsNull`() {
    assertNull(
      check(userUnlocked = true, active = false, enabled = true, micGranted = true, notificationsEnabled = true, freeBytes = enoughSpace),
    )
  }
}
