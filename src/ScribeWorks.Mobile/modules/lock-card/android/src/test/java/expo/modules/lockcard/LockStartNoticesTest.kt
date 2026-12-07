package expo.modules.lockcard

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test

class LockStartNoticesTest {
  @Test
  fun `LockStartNotices_Text_PerOutcome_NoTitle`() {
    assertEquals(
      "Couldn't start recording. Another app or a call is using the microphone.",
      LockStartNotices.text(StartOutcome.START_FAILED),
    )
    assertEquals(
      "ScribeWorks can't use the microphone. Open the app to allow it.",
      LockStartNotices.text(StartOutcome.NO_MIC_PERMISSION),
    )
    assertEquals("Not enough space to record.", LockStartNotices.text(StartOutcome.NO_SPACE))
    // The text is a function of the outcome alone, so no title, name or transcript can reach it.
    for (outcome in StartOutcome.values()) {
      val text = LockStartNotices.text(outcome) ?: continue
      assertFalse(text.contains("Meeting", ignoreCase = true))
    }
  }

  @Test
  fun `outcomes that need no notice give none`() {
    listOf(
      StartOutcome.STARTED,
      StartOutcome.ALREADY_RECORDING,
      StartOutcome.NEEDS_UNLOCK,
      StartOutcome.BEFORE_FIRST_UNLOCK,
      StartOutcome.NOTIFICATIONS_OFF,
    ).forEach { assertNull(it.name, LockStartNotices.text(it)) }
  }
}
