package app.scribeworks.mobile.wear

import kotlinx.coroutines.flow.StateFlow

sealed interface LinkState {
  data object NotConnected : LinkState

  data class Connected(val state: WatchState) : LinkState
}

enum class SendResult { SENT, NOT_CONNECTED, FAILED }

interface PhoneLink {
  val state: StateFlow<LinkState>

  /** Needs no collector: it looks up the reachable phone itself, so a Tile started cold can send. */
  suspend fun send(command: String, recordingId: String): SendResult
}
