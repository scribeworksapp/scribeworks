package app.scribeworks.mobile.wear.link

import android.util.Log
import app.scribeworks.mobile.wear.LinkState
import app.scribeworks.mobile.wear.PhoneLink
import app.scribeworks.mobile.wear.SendResult
import app.scribeworks.mobile.wear.StateOrder
import app.scribeworks.mobile.wear.WatchCommand
import app.scribeworks.mobile.wear.WatchProtocol
import app.scribeworks.mobile.wear.WatchState
import java.util.UUID
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.mapLatest
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/**
 * C1 in, C2 out, over the Wearable Data Layer. One instance per process (see PhoneLinks).
 *
 * The state is `NotConnected` while no phone node is reachable, otherwise `Connected` with the newest decoded C1 state
 * (idle when none has arrived). Listeners run only while something collects `state`; `send` needs no collector.
 *
 * The newest applied C1 state lives in this instance, not in the upstream, so StateOrder still holds after
 * WhileSubscribed stops and restarts the upstream. Every restart starts at `NotConnected` until the node lookup
 * confirms the phone. An upstream error shows `NotConnected` and restarts after a backoff while subscribed.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class DataLayerPhoneLink(
  private val states: StatePort,
  private val nodes: PhoneNodesPort,
  private val commands: CommandPort,
  scope: CoroutineScope,
  private val clock: () -> Long = System::currentTimeMillis,
  private val newId: () -> String = { UUID.randomUUID().toString() },
  private val onError: (Throwable) -> Unit = { Log.w(TAG, "Data Layer subscription failed", it) },
  private val retryDelayMs: Long = 3_000L,
) : PhoneLink {
  private sealed interface Event {
    data class Nodes(val ids: Set<String>) : Event

    data class Item(val bytes: ByteArray?) : Event

    object Failed : Event
  }

  /** The newest applied state. Written only by the one upstream collector, which runs one at a time. */
  @Volatile private var latest: WatchState? = null

  /** Registers both listeners, and only then reads the current values, so no change can fall between the two. */
  private fun upstream(): Flow<Event> {
    val nodeSignals =
      callbackFlow {
        val registration = nodes.register { trySend(Unit) }
        trySend(Unit) // The initial lookup, after registration.
        awaitClose { registration.close() }
      }
    // A newer signal cancels an older lookup, so an older answer can't overwrite a newer one.
    val nodeEvents = nodeSignals.mapLatest { Event.Nodes(nodes.reachable()) }
    val itemEvents =
      callbackFlow {
        val registration = states.register { trySend(Event.Item(it)) }
        // The read runs in this flow's scope: a failure ends the flow with that error.
        launch { send(Event.Item(states.current())) }
        awaitClose { registration.close() }
      }
    return merge(nodeEvents, itemEvents)
  }

  override val state: StateFlow<LinkState> =
    flow {
      while (true) {
        var reachable = false // Unknown counts as not connected until the lookup confirms.
        fun linkState(): LinkState =
          if (reachable) LinkState.Connected(latest ?: IDLE) else LinkState.NotConnected
        emit(linkState())
        upstream().catch { onError(it); emit(Event.Failed) }.collect { event ->
          when (event) {
            is Event.Nodes -> reachable = event.ids.isNotEmpty()
            is Event.Item -> {
              // An item that doesn't decode leaves the state as it was.
              val incoming = event.bytes?.let(WatchProtocol::decodeState)
              if (incoming != null) latest = StateOrder.apply(latest, incoming)
            }
            Event.Failed -> reachable = false
          }
          emit(linkState())
        }
        // The upstream only ends after a failure: back off, then listen again (a subscription, not a D11 command retry).
        delay(retryDelayMs)
      }
    }.stateIn(scope, SharingStarted.WhileSubscribed(
        stopTimeoutMillis = STOP_TIMEOUT_MS,
        // Reset the replay cache to NotConnected when the upstream stops, so a new subscriber never gets an old Connected.
        replayExpirationMillis = 0,
      ), LinkState.NotConnected)

  override suspend fun send(command: String, recordingId: String): SendResult {
    return try {
      val nodeId = nodes.reachable().minOrNull() ?: return SendResult.NOT_CONNECTED
      val bytes = WatchProtocol.encodeCommand(WatchCommand(newId(), command, recordingId, clock()))
      // One send, never retried (D11): a late Stop or Bookmark would land at the wrong moment.
      commands.send(nodeId, WatchProtocol.COMMAND_PATH, bytes)
      SendResult.SENT
    } catch (e: CancellationException) {
      throw e
    } catch (e: Exception) {
      SendResult.FAILED
    }
  }

  private companion object {
    val IDLE = WatchState("idle", "", 0, 0, 0)
    const val STOP_TIMEOUT_MS = 5_000L
    const val TAG = "DataLayerPhoneLink"
  }
}
