package expo.modules.backgroundcopy

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class KnownSerialsTest {
  // Joel's Note Pro, company id stripped: project 71 03, version 56 00 07 01, serial 8810B30280253374, then 44 14 00 04 01 01.
  private val advert = hex("02 71 03 04 56 00 07 01 08 88 10 B3 02 80 25 33 74 44 14 00 04 01 01")

  private fun hex(s: String) = s.split(" ").map { it.toInt(16).toByte() }.toByteArray()

  @Test
  fun `ScanFilter matches known serials only`() {
    assertTrue(KnownSerials.matches(advert, listOf("8810B30280253374")))
    assertTrue(KnownSerials.matches(advert, listOf("DEADBEEFDEADBEEF", "8810b30280253374")))
    assertFalse(KnownSerials.matches(advert, listOf("8810B30280253375")))
    assertFalse(KnownSerials.matches(advert, emptyList()))
    assertFalse(KnownSerials.matches(null, listOf("8810B30280253374")))
    assertFalse(KnownSerials.matches(advert, listOf("not hex", "881")))
  }

  @Test
  fun `parseHex rejects odd length and non hex`() {
    assertTrue(KnownSerials.parseHex("0AFF")!!.contentEquals(byteArrayOf(0x0A, 0xFF.toByte())))
    assertFalse(KnownSerials.parseHex("ABC") != null)
    assertFalse(KnownSerials.parseHex("ZZ") != null)
  }
}
