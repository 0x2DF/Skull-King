package io.github.skullking.join

import org.junit.Assert.assertEquals
import org.junit.Test

class RecentHostsTest {
    private fun h(n: Int) = Host("PC $n", "http://10.0.0.$n:3000/")

    @Test
    fun newestFirstWithoutDuplicates() {
        val list = RecentHosts.push(listOf(h(1), h(2), h(3)), h(2))
        assertEquals(listOf(h(2), h(1), h(3)), list)
    }

    @Test
    fun keepsAtMostFive() {
        var list = emptyList<Host>()
        for (i in 1..8) list = RecentHosts.push(list, h(i))
        assertEquals((8 downTo 4).map(::h), list)
    }

    @Test
    fun roundTripsThroughText() {
        val list = listOf(h(1), Host("Tab\tand\nnewline", "http://pc:3000/"))
        val back = RecentHosts.decode(RecentHosts.encode(list))
        assertEquals(listOf(h(1), Host("Tab and newline", "http://pc:3000/")), back)
    }

    @Test
    fun ignoresBrokenLines() {
        assertEquals(listOf(h(1)), RecentHosts.decode("garbage\n\nPC 1\thttp://10.0.0.1:3000/\nname\t"))
    }
}
