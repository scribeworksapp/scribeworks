package app.scribeworks.mobile.wear

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/** The phone link for tests: `emit` changes the state, `nextResult` is what `send` returns, `sent` records each call. */
class FakePhoneLink(initial: LinkState = LinkState.NotConnected) : PhoneLink {
  private val flow = MutableStateFlow(initial)
  override val state: StateFlow<LinkState> = flow

  var nextResult: SendResult = SendResult.SENT
  val sent = mutableListOf<Pair<String, String>>()

  fun emit(state: LinkState) {
    flow.value = state
  }

  override suspend fun send(command: String, recordingId: String): SendResult {
    sent += command to recordingId
    return nextResult
  }
}
