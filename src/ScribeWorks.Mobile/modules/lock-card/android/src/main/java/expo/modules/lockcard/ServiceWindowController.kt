package expo.modules.lockcard

/** Why [LockedSyncService] was started, from its intent action. */
enum class StartKind {
  /** JS called begin(): a [HandshakeSlot] is waiting for the service to say it is open. */
  BEGIN,

  /** RecorderService handed over at Stop. JS decides whether to carry on. */
  CONTINUE,

  /** The card's button. */
  RESUME,
  UNKNOWN,
  ;

  companion object {
    const val ACTION_BEGIN = "expo.modules.lockcard.BEGIN_SYNC_WINDOW"
    const val ACTION_CONTINUE = "expo.modules.lockcard.CONTINUE_AFTER_STOP"
    const val ACTION_RESUME = "expo.modules.lockcard.RESUME_SYNC_WINDOW"

    fun fromAction(action: String?): StartKind = when (action) {
      ACTION_BEGIN -> BEGIN
      ACTION_CONTINUE -> CONTINUE
      ACTION_RESUME -> RESUME
      else -> UNKNOWN
    }
  }
}

/** What [ServiceWindowController.admit] decided about one onStartCommand. */
sealed class Admission {
  /** Open the window; show [card] first. */
  data class Open(val card: CardView) : Admission()

  /** This service already holds the window. Answer startForeground with [card] and start nothing. */
  data class Duplicate(val card: CardView) : Admission()

  /**
   * Not wanted (a late start, another window open, unknown intent). Answer startForeground, then stop. With [keep] the
   * card another window is showing stays: answer startForeground with it, detach and repost it non-ongoing. Without it,
   * remove the card.
   */
  data class Refuse(val reason: String, val keep: CardView? = null) : Admission()
}

/** The running service, as the controller closes it. */
interface HeldWindow {
  /** Leaves the foreground and keeps the card, for a closing card to replace. */
  fun detachForeground()

  /** Leaves the foreground and takes the card away in the same step. */
  fun removeForeground()

  fun stop()

  fun releaseWakeLock()
}

/** The notification, as the controller posts it. */
interface CardSink {
  fun update(card: CardView)

  fun post(card: CardView, lingerMs: Long)

  fun cancel()
}

fun interface ServiceStarter {
  /** startForegroundService; throws when the system refuses. */
  fun start()
}

/**
 * The service window's state and its threading, with no Android types so the JVM tests it.
 *
 * Who settles what: begin() waits on a [StartHandshake] and the SERVICE settles it, from onStartCommand, after its
 * startForeground succeeded and the window is open ([opened]), or when startForeground threw ([startFailed]). begin()
 * settles it itself only when startForegroundService threw or the wait timed out. The slot is cleared by whoever settles
 * first, so a late service (after the timeout) finds nothing pending and is refused, and a duplicate start settles nothing
 * twice. Each startForegroundService obliges one startForeground call, so the service answers every start, even a refused one.
 */
class ServiceWindowController(
  private val cards: CardSink,
  private val starter: ServiceStarter,
  private val log: (String, Throwable?) -> Unit,
  private val beginTimeoutMs: Long = BEGIN_TIMEOUT_MS,
) {
  companion object {
    /** Well inside the system's deadline for startForeground after startForegroundService. */
    const val BEGIN_TIMEOUT_MS = 5_000L
  }

  private val lock = Any()
  private val slot = HandshakeSlot()
  private var startCard: CardView? = null
  private var held: HeldWindow? = null
  /** The card on screen: the service's, or the last one JS posted during a worker window. Null when none is known. */
  private var lastCard: CardView? = null

  /** Called from JS's begin(). True once the service window is open; false on any refusal. Blocks, so never on the main thread. */
  fun begin(card: CardView): Boolean {
    val handshake: StartHandshake
    synchronized(lock) {
      if (held != null || Windows.isOpen || slot.isPending) return false
      handshake = slot.open()
      startCard = card
    }
    try {
      starter.start()
    } catch (e: Exception) {
      log("The system refused to start the sync window", e)
      synchronized(lock) {
        slot.fail(e, handshake)
        startCard = null
      }
      return false
    }
    return try {
      handshake.await(beginTimeoutMs)
      true
    } catch (e: Exception) {
      val settledByUs = synchronized(lock) {
        startCard = null
        slot.fail(e, handshake)
      }
      if (settledByUs) {
        log("The sync window did not open", e)
        false
      } else {
        // The service settled while we timed out: its answer stands.
        try {
          handshake.await(1)
          true
        } catch (settled: Exception) {
          log("The sync window failed to open", settled)
          false
        }
      }
    }
  }

  /** onStartCommand, first. Decides, without side effects beyond settling a begin() that is already served. */
  fun admit(kind: StartKind): Admission = synchronized(lock) {
    if (held != null) {
      if (kind == StartKind.BEGIN) slot.complete()
      return Admission.Duplicate(lastCard ?: CardView.SAVING)
    }
    if (kind == StartKind.UNKNOWN) return Admission.Refuse("unknown start")
    if (Windows.isOpen) {
      if (kind == StartKind.BEGIN) slot.fail(IllegalStateException("Another background window is open"))
      // Before JS's first update() there is no known card, but startForeground replaces whatever is on screen anyway. A
      // worker window (the only other kind) keeps a swipeable "Saving…" that JS's first update() then replaces, rather
      // than a card that vanishes under it.
      return Admission.Refuse("another window is open", keep = lastCard ?: CardView.SAVING.takeIf { Windows.openKind == Windows.Kind.WORKER })
    }
    when (kind) {
      StartKind.BEGIN -> {
        val card = startCard
        if (!slot.isPending || card == null) Admission.Refuse("late start: begin already gave up") else Admission.Open(card)
      }
      StartKind.CONTINUE -> Admission.Open(CardView.SAVING)
      else -> Admission.Open(CardView.RESUMING)
    }
  }

  /** After startForeground succeeded for an [Admission.Open]. False when a window opened meanwhile: the service then stops. */
  fun opened(service: HeldWindow, kind: StartKind, card: CardView): Boolean = synchronized(lock) {
    if (!Windows.openService()) {
      if (kind == StartKind.BEGIN) slot.fail(IllegalStateException("Another background window is open"))
      startCard = null
      return false
    }
    held = service
    lastCard = card
    startCard = null
    if (kind == StartKind.BEGIN) slot.complete()
    true
  }

  /** startForeground threw (a start the system disallows). Fails the waiting begin(). */
  fun startFailed(kind: StartKind, error: Throwable) {
    synchronized(lock) {
      if (kind == StartKind.BEGIN) slot.fail(error)
      startCard = null
    }
  }

  /**
   * JS update(card): repost on the same id while any window is open, the service's or a worker's (a worker posts no card
   * of its own). A worker window can end without JS's end(), so its card is never ongoing: the person can swipe it away.
   * A late update after the close does nothing.
   */
  fun update(card: CardView) {
    val shown = synchronized(lock) {
      if (held == null && Windows.openKind != Windows.Kind.WORKER) return
      val shown = if (held == null) card.copy(ongoing = false) else card
      lastCard = shown
      shown
    }
    cards.update(shown)
  }

  /**
   * JS end(card, lingerMs). See the C1 contract: with a service, leave the foreground once, post or cancel, stop, then
   * `closed done`. With no card the service removes it: after a detach Android still counts the notification as the
   * service's for a moment and ignores the app's cancel, which leaves the last card up for good.
   */
  fun end(card: CardView?, lingerMs: Long) {
    val service = synchronized(lock) { held.also { held = null; lastCard = null } }
    if (service != null) {
      if (card != null) service.detachForeground() else service.removeForeground()
      leave(card, lingerMs)
      service.stop()
      service.releaseWakeLock()
      Windows.release("done")
    } else {
      leave(card, lingerMs)
      // A worker window waits on a latch: this frees it. With nothing open this is a no-op and sends nothing.
      Windows.releaseIf(Windows.Kind.WORKER, "done")
    }
  }

  /** The 6 h / 24 h dataSync budget is used up. Stops at once; JS posts the card when it sees `closed budget`. */
  fun onTimeout(service: HeldWindow) {
    val mine = synchronized(lock) {
      if (held !== service) false else { held = null; lastCard = null; true }
    }
    if (!mine) return
    service.detachForeground()
    service.stop()
    service.releaseWakeLock()
    Windows.release("budget")
  }

  /** The service is gone without end() (the task finished or the process is being torn down). */
  fun onDestroy(service: HeldWindow) {
    val mine = synchronized(lock) {
      if (held !== service) false else { held = null; lastCard = null; true }
    }
    if (!mine) return
    service.releaseWakeLock()
    Windows.release("stopped")
  }

  private fun leave(card: CardView?, lingerMs: Long) {
    if (card != null) cards.post(card, lingerMs) else cards.cancel()
  }
}

