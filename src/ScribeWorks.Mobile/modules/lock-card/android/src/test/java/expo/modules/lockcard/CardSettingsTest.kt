package expo.modules.lockcard

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CardSettingsTest {
  @Test
  fun CardSettings_ReportsDisabledChannel() {
    assertFalse("channel switched off", CardSettings.cardsEnabled(true, 0))
    assertFalse("notifications off", CardSettings.cardsEnabled(false, 3))
    assertFalse("notifications off, no channel", CardSettings.cardsEnabled(false, null))
    assertTrue("channel on", CardSettings.cardsEnabled(true, 3))
    assertTrue("no channel yet", CardSettings.cardsEnabled(true, null))
    assertTrue("low importance is still shown", CardSettings.cardsEnabled(true, 2))
  }
}
