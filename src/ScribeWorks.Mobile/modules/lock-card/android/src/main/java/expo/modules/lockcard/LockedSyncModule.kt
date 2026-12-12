package expo.modules.lockcard

import android.content.Context
import java.util.concurrent.Executors
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** The Android side of C1 (`LockedSyncNative`). Each function delegates to the file a later task owns. */
class LockedSyncModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw CodedException("ERR_NO_CONTEXT", "No Android context", null)

  private val beginExecutor = Executors.newCachedThreadPool { runnable -> Thread(runnable, "LockedSync-begin").apply { isDaemon = true } }

  private val sink = SyncEvents.Sink { name, body -> sendEvent(name, body) }
  private val observed = ObservedEvents(attach = { SyncEvents.attach(sink) }, detach = { SyncEvents.detach(sink) })

  override fun definition() = ModuleDefinition {
    Name("LockedSync")

    Events("window", "action", "thermal")

    // Events queue in SyncEvents until JS observes, then flush in order. Expo fires these per event name, so the one sink
    // detaches only when the last observed name is gone.
    OnStartObserving { observed.started() }

    OnStopObserving { observed.stopped() }

    OnDestroy { observed.destroyed() }

    // begin() waits up to 5 s for the service, so it runs on the module's own executor and settles the promise itself:
    // Expo's shared async queue stays free for every other module's calls.
    AsyncFunction("begin") { card: CardPayload, promise: Promise ->
      val ctx = context
      beginExecutor.execute {
        try {
          promise.resolve(ServiceWindow.begin(ctx, card))
        } catch (e: Exception) {
          promise.reject(CodedException("ERR_BEGIN", e.message ?: "begin failed", e))
        }
      }
    }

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

    Function("isIgnoringBatteryOptimizations") { BatteryOptimization.isIgnoring(context) }

    Function("openBatteryOptimizationSettings") { BatteryOptimization.openSettings(context) }
  }
}
