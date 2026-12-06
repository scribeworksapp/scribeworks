package expo.modules.lockcard

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CardMappingTest {
  private val transcribing = CardView("Transcribing", "1 of 2 · then uploads to books.example", 0.42, true, null, null)

  @Test
  fun CardNotifier_MapsPayload() {
    val live = CardMapping.live(transcribing)
    assertEquals("Transcribing 42%", live.title)
    assertEquals("1 of 2 · then uploads to books.example", live.text)
    assertEquals(42, live.progressPercent)
    assertTrue(live.ongoing)
    assertEquals(0L, live.timeoutAfterMs)
    assertNull(live.actionId)

    val waiting = CardView("Waiting for Wi-Fi", "2 to upload", null, false, "use_mobile_data", "Use mobile data")
    val spec = CardMapping.live(waiting)
    assertEquals("Waiting for Wi-Fi", spec.title)
    assertNull("no bar without progress", spec.progressPercent)
    assertFalse(spec.ongoing)
    assertEquals("use_mobile_data", spec.actionId)
    assertEquals("Use mobile data", spec.actionLabel)
  }

  @Test
  fun `a text that already names the percent is not given a second one`() {
    val hot = CardView("Paused · phone hot", "1 of 2 at 42%. Carries on when it cools down.", 0.42, true, null, null)
    assertEquals("Paused · phone hot", CardMapping.live(hot).title)
    assertEquals(42, CardMapping.live(hot).progressPercent)
  }

  @Test
  fun `progress is clamped and rounded`() {
    assertEquals(100, CardMapping.live(transcribing.copy(progress = 1.7)).progressPercent)
    assertEquals(0, CardMapping.live(transcribing.copy(progress = -0.2)).progressPercent)
    assertEquals(13, CardMapping.live(transcribing.copy(progress = 0.125)).progressPercent)
  }

  @Test
  fun `the closing card is never ongoing and times out after the linger`() {
    val closing = CardMapping.closing(transcribing.copy(ongoing = true), 60_000)
    assertFalse(closing.ongoing)
    assertEquals(60_000L, closing.timeoutAfterMs)
    assertEquals(0L, CardMapping.closing(transcribing, 0).timeoutAfterMs)
  }

  @Test
  fun CardNotifier_PublicVersionHasNoCardText() {
    for (spec in listOf(CardMapping.live(transcribing), CardMapping.closing(transcribing, 1000))) {
      assertEquals(CardMapping.PUBLIC_TITLE, spec.publicTitle)
      assertEquals(CardMapping.PUBLIC_TEXT, spec.publicText)
      assertFalse(spec.publicText.contains("books.example"))
      assertFalse(spec.publicText.contains("%"))
      assertFalse(spec.publicTitle.contains("Transcribing"))
    }
  }
}
