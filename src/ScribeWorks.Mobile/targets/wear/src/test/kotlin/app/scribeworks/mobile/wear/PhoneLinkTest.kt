package app.scribeworks.mobile.wear

import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Test

class PhoneLinkTest {
  private val recording = WatchState("recording", "r1", 1000, 5000, 0)

  @Test
  fun offline_link_is_not_connected_and_sends_nothing() = runBlocking {
    assertEquals(LinkState.NotConnected, OfflinePhoneLink.state.value)
    assertEquals(SendResult.NOT_CONNECTED, OfflinePhoneLink.send("pause", "r1"))
  }

  @Test
  fun fake_link_emits_and_records_sends() = runBlocking {
    val link = FakePhoneLink()
    link.emit(LinkState.Connected(recording))
    assertEquals(LinkState.Connected(recording), link.state.value)

    link.nextResult = SendResult.FAILED
    assertEquals(SendResult.FAILED, link.send("stop", "r1"))
    assertEquals(listOf("stop" to "r1"), link.sent)
  }
}
