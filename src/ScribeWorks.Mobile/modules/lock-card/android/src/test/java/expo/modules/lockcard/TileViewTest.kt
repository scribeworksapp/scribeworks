package expo.modules.lockcard

import org.junit.Assert.assertEquals
import org.junit.Test

class TileViewTest {
  private fun view(
    userUnlocked: Boolean = true,
    enabled: Boolean = true,
    cardsEnabled: Boolean = true,
    phase: Phase? = null,
    elapsedMs: Long = 0,
  ) = TileView.render(userUnlocked, enabled, cardsEnabled, phase, elapsedMs)

  @Test
  fun TileView_Idle_ShowsRecordScribeWorks() {
    assertEquals(TileModel(TileStatus.INACTIVE, "Record", "ScribeWorks"), view())
  }

  @Test
  fun TileView_Recording_ShowsTimeAndTapToStop() {
    assertEquals(TileModel(TileStatus.ACTIVE, "Recording 14:06", "ScribeWorks · Tap to stop"), view(phase = Phase.RECORDING, elapsedMs = 846_000))
  }

  @Test
  fun TileView_Paused_ShowsPaused() {
    assertEquals(TileModel(TileStatus.ACTIVE, "Paused 14:06", "ScribeWorks · Tap to stop"), view(phase = Phase.PAUSED, elapsedMs = 846_000))
  }

  @Test
  fun TileView_BeforeFirstUnlock_ShowsUnlockOnce() {
    val expected = TileModel(TileStatus.INACTIVE, "Record", "Unlock once to record")
    assertEquals(expected, view(userUnlocked = false))
    assertEquals(expected, view(userUnlocked = false, phase = Phase.RECORDING, elapsedMs = 5000))
    assertEquals(expected, view(userUnlocked = false, enabled = false, cardsEnabled = false))
  }

  @Test
  fun TileView_SettingOff_ShowsUnlockToRecord() {
    assertEquals(TileModel(TileStatus.INACTIVE, "Record", "Unlock to record"), view(enabled = false))
  }

  @Test
  fun TileView_NotificationsOff_ShowsUnlockToRecord() {
    assertEquals(TileModel(TileStatus.INACTIVE, "Record", "Unlock to record"), view(cardsEnabled = false))
  }
}
