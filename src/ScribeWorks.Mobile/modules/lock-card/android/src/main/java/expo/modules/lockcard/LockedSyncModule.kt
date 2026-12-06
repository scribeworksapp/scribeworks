package expo.modules.lockcard

import android.content.Context
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** The Android side of C1 (`LockedSyncNative`). Each function delegates to the file a later task owns. */
class LockedSyncModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw CodedException("ERR_NO_CONTEXT", "No Android context", null)

  private val sink = SyncEvents.Sink { name, body -> sendEvent(name, body) }

  override fun definition() = ModuleDefinition {
    Name("LockedSync")

    Events("window", "action", "thermal")

    // Events queue in SyncEvents until JS observes, then flush in order.
    OnStartObserving { SyncEvents.attach(sink) }

    OnStopObserving { SyncEvents.detach(sink) }

    OnDestroy { SyncEvents.detach(sink) }

    AsyncFunction("begin") { card: CardPayload -> ServiceWindow.begin(context, card) }

    // iOS only: arming has no meaning on Android.
    Function("arm") { _: CardPayload? -> }

    Function("update") { card: CardPayload -> ServiceWindow.update(context, card) }

    Function("end") { card: CardPayload?, lingerMs: Double -> ServiceWindow.end(context, card, lingerMs.toLong()) }

    Function("schedule") { reason: String, delayMs: Double -> WorkerWindows.schedule(context, reason, delayMs.toLong()) }

    // iOS only: the widget snapshot has no Android surface (no Android widget).
    Function("writeWidget") { _: Map<String, Any?> -> }

    AsyncFunction("cardAllowed") { CardSettings.cardAllowed(context) }

    Function("openCardSettings") { CardSettings.openCardSettings(context) }

    Function("isHot") { Thermal.isHot(context) }

    Function("continuedSupported") { true }
  }
}
