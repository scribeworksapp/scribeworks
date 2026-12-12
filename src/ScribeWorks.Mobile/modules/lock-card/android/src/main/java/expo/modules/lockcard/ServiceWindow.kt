package expo.modules.lockcard

import android.content.Context
import android.content.Intent
import android.util.Log

/** The foreground-service window behind `begin`, `update` and `end` (C1). The state and threading live in [ServiceWindowController]. */
object ServiceWindow {
  private const val TAG = "LockedSync"

  @Volatile private var appContext: Context? = null

  internal val controller = ServiceWindowController(
    cards = object : CardSink {
      override fun update(card: CardView) = CardNotifier.update(requireContext(), card)

      override fun post(card: CardView, lingerMs: Long) = CardNotifier.postClosing(requireContext(), card, lingerMs)

      // The recorder's card shares the id, so clearing a leftover sync card never touches a running recording.
      override fun cancel() {
        if (!RecorderController.active) CardNotifier.cancel(requireContext())
      }
    },
    starter = {
      val context = requireContext()
      context.startForegroundService(Intent(context, LockedSyncService::class.java).setAction(StartKind.ACTION_BEGIN))
    },
    log = { message, error -> Log.w(TAG, message, error) },
  )

  /** Resolves true once the service window is open, false when it could not open. Blocks up to 5 s, so the module runs it on its own executor, never on the main thread or Expo's shared queue. */
  fun begin(context: Context, card: CardPayload): Boolean {
    appContext = context.applicationContext
    return controller.begin(card.toView())
  }

  fun update(context: Context, card: CardPayload) {
    appContext = context.applicationContext
    controller.update(card.toView())
  }

  fun end(context: Context, card: CardPayload?, lingerMs: Long) {
    appContext = context.applicationContext
    controller.end(card?.let { it.toView() }, lingerMs)
  }

  internal fun remember(context: Context) {
    appContext = context.applicationContext
  }

  private fun requireContext(): Context = appContext ?: throw IllegalStateException("No Android context yet")
}

private fun CardPayload.toView() = CardView(title, text, progress, ongoing, action?.id, action?.label)
