package app.scribeworks.mobile.wear.link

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
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.flow.stateIn

/** The three Play Services clients, as small interfaces so JVM tests can fake them. */
interface StatePort {
  /** The bytes of the item at STATE_PATH now, or null when there is none. */
  suspend fun current(): ByteArray?

  /** The bytes of every change to the item at STATE_PATH. Listening starts when collected. */
  fun changes(): Flow<ByteArray>
}

interface PhoneNodesPort {
  /** The ids of the reachable nodes with the phone capability. */
  suspend fun reachable(): Set<String>

  /** The reachable ids again after each change. Listening starts when collected. */
  fun changes(): Flow<Set<String>>
}

interface CommandPort {
  suspend fun send(nodeId: String, path: String, bytes: ByteArray)
}

/**
 * C1 in, C2 out, over the Wearable Data Layer. One instance per process (see PhoneLinks).
 *
 * The state is `NotConnected` while no phone node is reachable, otherwise `Connected` with the newest decoded C1 state
 * (idle when none has arrived). Listeners run only while something collects `state`; `send` needs no collector.
 */
class DataLayerPhoneLink(
  private val states: StatePort,
  private val nodes: PhoneNodesPort,
  private val commands: CommandPort,
  scope: CoroutineScope,
  private val clock: () -> Long = System::currentTimeMillis,
  private val newId: () -> String = { UUID.randomUUID().toString() },
) : PhoneLink {
  private sealed interface Event {
    data class InitialNodes(val ids: Set<String>) : Event

    data class Nodes(val ids: Set<String>) : Event

    data class Item(val bytes: ByteArray?) : Event
  }

  override val state: StateFlow<LinkState> =
    flow {
      var reachable = false
      var sawNodeChange = false
      var latest: WatchState? = null

      fun linkState(): LinkState =
        if (reachable) LinkState.Connected(latest ?: IDLE) else LinkState.NotConnected

      // Listeners come first in the merge, and every event folds here in one collector, so there is no race between
      // them. The initial reads can resolve late: an item goes through StateOrder, and a node read is dropped once a
      // listener has reported the nodes.
      val events: Flow<Event> =
        merge(
          nodes.changes().map { Event.Nodes(it) },
          states.changes().map { Event.Item(it) },
          flow { emit(Event.InitialNodes(nodes.reachable())) },
          flow { emit(Event.Item(states.current())) },
        )
      emit(linkState())
      events.collect { event ->
        when (event) {
          is Event.InitialNodes -> if (!sawNodeChange) reachable = event.ids.isNotEmpty()
          is Event.Nodes -> {
            sawNodeChange = true
            reachable = event.ids.isNotEmpty()
          }
          is Event.Item -> {
            // An item that doesn't decode leaves the state as it was.
            val incoming = event.bytes?.let(WatchProtocol::decodeState)
            if (incoming != null) latest = StateOrder.apply(latest, incoming)
          }
        }
        emit(linkState())
      }
    }.stateIn(scope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MS), LinkState.NotConnected)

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
  }
}
