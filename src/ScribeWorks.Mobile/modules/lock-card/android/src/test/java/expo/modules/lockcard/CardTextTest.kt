package expo.modules.lockcard

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CardTextTest {
  @Test
  fun `recording shows the title and no text`() {
    val card = CardState(Phase.RECORDING, 30_000, 0)
    assertEquals("Recording", CardText.title(card))
    assertNull(CardText.text(card))
  }

  @Test
  fun `paused at 112 seconds shows the frozen time`() {
    val card = CardState(Phase.PAUSED, 112_000, 0)
    assertEquals("Paused", CardText.title(card))
    assertEquals("Paused · 1:52", CardText.text(card))
  }

  @Test
  fun `one bookmark is singular`() {
    assertEquals("1 bookmark", CardText.text(CardState(Phase.RECORDING, 5_000, 1)))
  }

  @Test
  fun `two bookmarks are plural`() {
    assertEquals("2 bookmarks", CardText.text(CardState(Phase.RECORDING, 5_000, 2)))
  }

  @Test
  fun `paused with bookmarks shows both`() {
    assertEquals("Paused · 0:05 · 2 bookmarks", CardText.text(CardState(Phase.PAUSED, 5_000, 2)))
  }
}
