package expo.modules.lockcard

/** The card JS sends (C1), as plain values. Kotlin shows it and builds no text of its own beyond the generic ones below. */
data class CardView(
  val title: String,
  val text: String,
  /** 0 to 1, or null for no bar. */
  val progress: Double?,
  val ongoing: Boolean,
  val actionId: String?,
  val actionLabel: String?,
) {
  companion object {
    /** Shown from Stop until JS posts its first update. */
    val SAVING = CardView("ScribeWorks", "Saving…", null, true, null, null)

    /** Shown when a card button starts the service, until JS posts its first update. */
    val RESUMING = CardView("ScribeWorks", "Syncing…", null, true, null, null)
  }
}

/** What the notification shows. Pure, so the mapping is tested on the JVM. */
data class NotificationSpec(
  val title: String,
  val text: String,
  /** A determinate bar, or null for none. */
  val progressPercent: Int?,
  val ongoing: Boolean,
  val actionId: String?,
  val actionLabel: String?,
  /** 0 keeps the card until it is swiped. */
  val timeoutAfterMs: Long,
  /** The lock-screen version while the phone is locked and private notifications are hidden. */
  val publicTitle: String,
  val publicText: String,
)

object CardMapping {
  const val PUBLIC_TITLE = "ScribeWorks"
  const val PUBLIC_TEXT = "Syncing recordings"

  /**
   * The window's live card: the stage in the title, the percent beside it when the bar is determinate (unless the card's
   * own text already says it), the bar itself, ongoing as JS asked.
   */
  fun live(card: CardView): NotificationSpec = spec(card, ongoing = card.ongoing, timeoutAfterMs = 0)

  /** The card left behind when the window closes: never ongoing, swipeable, removed after [lingerMs] when above 0. */
  fun closing(card: CardView, lingerMs: Long): NotificationSpec = spec(card, ongoing = false, timeoutAfterMs = lingerMs.coerceAtLeast(0))

  private fun spec(card: CardView, ongoing: Boolean, timeoutAfterMs: Long): NotificationSpec {
    val percent = card.progress?.let { Math.round(it.coerceIn(0.0, 1.0) * 100).toInt() }
    val title = if (percent != null && !card.text.contains("%")) "${card.title} $percent%" else card.title
    return NotificationSpec(
      title = title,
      text = card.text,
      progressPercent = percent,
      ongoing = ongoing,
      actionId = card.actionId,
      actionLabel = card.actionLabel,
      timeoutAfterMs = timeoutAfterMs,
      publicTitle = PUBLIC_TITLE,
      publicText = PUBLIC_TEXT,
    )
  }
}
