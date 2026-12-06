package expo.modules.lockcard

import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

/** `CardPayload` from C1. Text is the stage, counts and percent only, never a title or a person. */
class CardPayload : Record {
  @Field var title: String = ""
  @Field var text: String = ""
  @Field var progress: Double? = null
  @Field var ongoing: Boolean = false
  @Field var action: CardAction? = null
}

class CardAction : Record {
  @Field var id: String = ""
  @Field var label: String = ""
}
