package expo.modules.lockcard

import org.junit.Assert.assertEquals
import org.junit.Test

class CardStateTest {
  @Test
  fun `chronometerBase is now minus elapsed`() {
    val card = CardState(Phase.RECORDING, 90_000, 0)
    assertEquals(1_765_000_000_000L - 90_000, card.chronometerBase(1_765_000_000_000L))
  }

  @Test
  fun `chronometerBase of a fresh recording is now`() {
    assertEquals(5_000L, CardState(Phase.RECORDING, 0, 0).chronometerBase(5_000L))
  }

  @Test
  fun `chronometerBase while paused still uses the frozen elapsed time`() {
    assertEquals(7_000L, CardState(Phase.PAUSED, 3_000, 2).chronometerBase(10_000L))
  }
}
