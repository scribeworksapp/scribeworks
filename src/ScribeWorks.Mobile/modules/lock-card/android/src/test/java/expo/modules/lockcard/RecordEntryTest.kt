package expo.modules.lockcard

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RecordEntryTest {
  @Test
  fun `isAliasLaunch_AliasClass_IsTrue`() {
    assertTrue(RecordEntry.isAliasLaunch("expo.modules.lockcard.RecordEntry"))
  }

  @Test
  fun `isAliasLaunch_StartActivityOrNull_IsFalse`() {
    assertFalse(RecordEntry.isAliasLaunch("expo.modules.lockcard.StartActivity"))
    assertFalse(RecordEntry.isAliasLaunch(null))
  }
}
