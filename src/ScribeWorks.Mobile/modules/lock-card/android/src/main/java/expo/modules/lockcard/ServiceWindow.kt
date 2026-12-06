package expo.modules.lockcard

import android.content.Context

/** Stub. The foreground-service window. TODO: replaced by the real window that starts LockedSyncService. */
object ServiceWindow {
  /** TODO: start the service showing the card and resolve true; false is the refusal answer. */
  fun begin(context: Context, card: CardPayload): Boolean = false

  /** TODO: repost the open window's notification. */
  fun update(context: Context, card: CardPayload) {}

  /** TODO: close the open window, posting or removing the final card. */
  fun end(context: Context, card: CardPayload?, lingerMs: Long) {}
}
