package expo.modules.lockcard

import org.junit.Assert.assertEquals
import org.junit.Test

class TileClickTest {
  private fun route(
    userUnlocked: Boolean = true,
    keyguardLocked: Boolean = true,
    enabled: Boolean = true,
    cardsEnabled: Boolean = true,
    phase: Phase? = null,
  ) = TileClick.route(userUnlocked, keyguardLocked, enabled, cardsEnabled, phase)

  @Test
  fun TileClick_Recording_Stops() {
    assertEquals(TileAction.STOP, route(phase = Phase.RECORDING))
    // Whatever else is off, a running recording stops.
    assertEquals(TileAction.STOP, route(phase = Phase.RECORDING, enabled = false, cardsEnabled = false))
  }

  @Test
  fun TileClick_Paused_Stops() {
    assertEquals(TileAction.STOP, route(phase = Phase.PAUSED, enabled = false))
  }

  @Test
  fun TileClick_SettingOnLocked_Starts() {
    assertEquals(TileAction.START, route())
  }

  @Test
  fun TileClick_SettingOffLocked_UnlocksThenStarts() {
    assertEquals(TileAction.UNLOCK_THEN_START, route(enabled = false))
  }

  @Test
  fun TileClick_SettingOffUnlocked_Starts() {
    assertEquals(TileAction.START, route(enabled = false, keyguardLocked = false))
  }

  @Test
  fun TileClick_BeforeFirstUnlock_UnlocksOnly() {
    assertEquals(TileAction.UNLOCK_ONLY, route(userUnlocked = false, enabled = false, cardsEnabled = false))
  }

  @Test
  fun TileClick_NotificationsOff_UnlocksThenOpensSetup() {
    assertEquals(TileAction.UNLOCK_THEN_OPEN_SETUP, route(cardsEnabled = false))
  }
}
