package io.github.skullking.join

import android.content.Context
import androidx.core.content.edit

/** The last few hosts joined, newest first, so the next game night is one tap away. */
class RecentHosts(context: Context) {
    private val prefs = context.getSharedPreferences("hosts", Context.MODE_PRIVATE)

    fun all(): List<Host> = decode(prefs.getString(KEY, null).orEmpty())

    fun add(host: Host) {
        prefs.edit { putString(KEY, encode(push(all(), host))) }
    }

    companion object {
        private const val KEY = "recent"
        const val MAX = 5

        /** [host] first, without an older entry for the same page, at most [MAX] long. */
        fun push(list: List<Host>, host: Host): List<Host> =
            (listOf(host) + list.filter { it.url != host.url }).take(MAX)

        fun encode(list: List<Host>): String =
            list.joinToString("\n") { "${clean(it.name)}\t${clean(it.url)}" }

        fun decode(text: String): List<Host> =
            text.lineSequence()
                .mapNotNull { line ->
                    val parts = line.split('\t')
                    if (parts.size == 2 && parts[1].isNotEmpty()) Host(parts[0], parts[1]) else null
                }
                .toList()

        private fun clean(s: String) = s.replace('\t', ' ').replace('\n', ' ')
    }
}
