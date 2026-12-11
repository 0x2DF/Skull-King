package io.github.skullking.join

import java.net.URI
import java.net.URISyntaxException

/** A game host: what the list shows and the page the game loads from. */
data class Host(val name: String, val url: String, val version: Int? = null)

/** Turning what players type, scan or discover into the URL the game loads from. Pure: no Android. */
object HostAddress {
    /** The port `pnpm lan` serves on. */
    const val DEFAULT_PORT = 3000

    /**
     * Typed text → page URL. Accepts `192.168.1.20`, `192.168.1.20:5173`, `pc.local` or a full
     * `http://192.168.1.20:3000/#ABCDE`. Without a scheme and port, the port is [DEFAULT_PORT].
     */
    fun fromInput(raw: String): String? {
        val text = raw.trim()
        if (text.isEmpty() || text.any { it.isWhitespace() }) return null
        val explicit = text.contains("://")
        val uri = parse(if (explicit) text else "http://$text") ?: return null
        val port = if (uri.port == -1 && !explicit) DEFAULT_PORT else uri.port
        return build(uri, port)
    }

    /** A scanned QR code → page URL. QR codes from the host are always full http(s) URLs. */
    fun fromQr(raw: String): String? {
        val text = raw.trim()
        if (!text.contains("://")) return null
        val uri = parse(text) ?: return null
        return build(uri, uri.port)
    }

    /** A resolved mDNS service → page URL. */
    fun fromService(address: String, port: Int, path: String?): String? {
        if (address.isEmpty() || port !in 1..65535) return null
        val bare = address.substringBefore('%') // drop an IPv6 scope id
        val host = if (bare.contains(':')) "[$bare]" else bare
        val p = path?.takeIf { it.startsWith("/") } ?: "/"
        return "http://$host:$port$p"
    }

    /** `http://192.168.1.20:3000/#ABCDE` → `http://192.168.1.20:3000/`: the host, not a room. */
    fun withoutFragment(url: String): String = url.substringBefore('#')

    /** `scheme://host:port` of [url], lower-cased, with the default port made explicit. */
    fun origin(url: String): String? {
        val uri = parse(url) ?: return null
        val scheme = uri.scheme?.lowercase() ?: return null
        val host = uri.host?.lowercase() ?: return null
        val port = if (uri.port != -1) uri.port else if (scheme == "https") 443 else 80
        return "$scheme://$host:$port"
    }

    /** True when [url] belongs to the game host at [origin]: everything else opens in a browser. */
    fun sameOrigin(url: String, origin: String): Boolean = origin(url)?.let { it == origin } == true

    /** `192.168.1.20:3000`, for a host that has no announced name. */
    fun label(url: String): String {
        val uri = parse(url) ?: return url
        return if (uri.port == -1) uri.host ?: url else "${uri.host}:${uri.port}"
    }

    private fun parse(text: String): URI? {
        val uri = try {
            URI(text)
        } catch (e: URISyntaxException) {
            return null
        }
        if (uri.scheme?.lowercase() !in setOf("http", "https")) return null
        if (uri.host.isNullOrEmpty()) return null
        return uri
    }

    private fun build(uri: URI, port: Int): String {
        val scheme = uri.scheme.lowercase()
        val portPart = if (port == -1) "" else ":$port"
        val path = uri.rawPath?.takeIf { it.isNotEmpty() } ?: "/"
        val query = uri.rawQuery?.let { "?$it" } ?: ""
        val fragment = uri.rawFragment?.let { "#$it" } ?: ""
        return "$scheme://${uri.host}$portPart$path$query$fragment"
    }
}
