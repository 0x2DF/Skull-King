package io.github.skullking.join

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class HostAddressTest {
    @Test
    fun typedAddressGetsHttpAndTheLanPort() {
        assertEquals("http://192.168.1.20:3000/", HostAddress.fromInput("192.168.1.20"))
        assertEquals("http://192.168.1.20:3000/", HostAddress.fromInput("  192.168.1.20  "))
        assertEquals("http://pc.local:3000/", HostAddress.fromInput("pc.local"))
    }

    @Test
    fun typedPortAndPathAreKept() {
        assertEquals("http://192.168.1.20:5173/", HostAddress.fromInput("192.168.1.20:5173"))
        assertEquals("http://192.168.1.20:3000/#ABCDE", HostAddress.fromInput("192.168.1.20:3000/#ABCDE"))
    }

    @Test
    fun fullUrlsAreTakenAsTyped() {
        assertEquals("http://pc:3000/#ABCDE", HostAddress.fromInput("http://pc:3000/#ABCDE"))
        assertEquals("http://pc/", HostAddress.fromInput("http://pc"))
        assertEquals("https://example.com/x?y=1", HostAddress.fromInput("HTTPS://example.com/x?y=1"))
    }

    @Test
    fun junkIsRejected() {
        for (bad in listOf("", "   ", "192.168.1.20 3000", "ftp://pc/", "http://", "not a url", "::::")) {
            assertNull(bad, HostAddress.fromInput(bad))
        }
    }

    @Test
    fun qrCodesMustBeFullUrls() {
        assertEquals("http://192.168.1.20:3000/#KTB9D", HostAddress.fromQr("http://192.168.1.20:3000/#KTB9D"))
        assertEquals("http://192.168.1.20:3000/", HostAddress.fromQr("http://192.168.1.20:3000/"))
        assertNull(HostAddress.fromQr("192.168.1.20"))
        assertNull(HostAddress.fromQr("WIFI:S:home;T:WPA;P:secret;;"))
        assertNull(HostAddress.fromQr("mailto:a@b.c"))
    }

    @Test
    fun servicesBecomeUrls() {
        assertEquals("http://192.168.1.20:3000/", HostAddress.fromService("192.168.1.20", 3000, "/"))
        assertEquals("http://192.168.1.20:5173/", HostAddress.fromService("192.168.1.20", 5173, null))
        assertEquals("http://192.168.1.20:3000/", HostAddress.fromService("192.168.1.20", 3000, "bogus"))
        assertEquals("http://[fe80::1]:3000/", HostAddress.fromService("fe80::1%wlan0", 3000, "/"))
        assertNull(HostAddress.fromService("", 3000, "/"))
        assertNull(HostAddress.fromService("192.168.1.20", 0, "/"))
    }

    @Test
    fun originsCompareSchemeHostAndPort() {
        val o = HostAddress.origin("http://192.168.1.20:3000/#ABCDE")!!
        assertEquals("http://192.168.1.20:3000", o)
        assertTrue(HostAddress.sameOrigin("http://192.168.1.20:3000/api/x", o))
        assertFalse(HostAddress.sameOrigin("http://192.168.1.20:5173/", o))
        assertFalse(HostAddress.sameOrigin("https://github.com/", o))
        assertFalse(HostAddress.sameOrigin("javascript:alert(1)", o))
        assertEquals("http://pc:80", HostAddress.origin("http://PC/"))
    }

    @Test
    fun labelsAndFragments() {
        assertEquals("192.168.1.20:3000", HostAddress.label("http://192.168.1.20:3000/#ABCDE"))
        assertEquals("pc", HostAddress.label("http://pc/"))
        assertEquals("http://192.168.1.20:3000/", HostAddress.withoutFragment("http://192.168.1.20:3000/#ABCDE"))
    }
}
