package io.github.skullking.join

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.net.wifi.WifiManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import java.net.Inet4Address
import java.net.InetAddress

/**
 * Finds PCs running `pnpm lan` by browsing for their mDNS announcement (`_skullking._tcp`).
 * [onChange] always runs on the main thread with the current list, sorted by name.
 */
class HostDiscovery(private val context: Context, private val onChange: (List<Host>) -> Unit) {
    private val nsd = context.getSystemService(NsdManager::class.java)
    private val wifi = context.applicationContext.getSystemService(WifiManager::class.java)
    private val main = Handler(Looper.getMainLooper())

    private val hosts = LinkedHashMap<String, Host>()
    private var listener: NsdManager.DiscoveryListener? = null
    private var lock: WifiManager.MulticastLock? = null

    // Android 14+: one callback per service, kept up to date by the system.
    private val infoCallbacks = mutableListOf<Any>()

    // Older Android resolves one service at a time.
    private val pending = ArrayDeque<NsdServiceInfo>()
    private var resolving = false

    val isRunning get() = listener != null

    fun start() {
        if (listener != null) return
        // Without this many phones drop multicast packets, and nothing is ever found.
        lock = wifi.createMulticastLock("skull-king-discovery").apply {
            setReferenceCounted(false)
            acquire()
        }
        val l = object : NsdManager.DiscoveryListener {
            override fun onDiscoveryStarted(serviceType: String) {}
            override fun onDiscoveryStopped(serviceType: String) {}
            override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) {
                main.post { stop() }
            }

            override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) {}
            override fun onServiceFound(info: NsdServiceInfo) {
                main.post { if (listener != null) resolve(info) }
            }

            override fun onServiceLost(info: NsdServiceInfo) {
                main.post { remove(info.serviceName) }
            }
        }
        listener = l
        nsd.discoverServices(SERVICE_TYPE, NsdManager.PROTOCOL_DNS_SD, l)
    }

    fun stop() {
        listener?.let { runCatching { nsd.stopServiceDiscovery(it) } }
        listener = null
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            for (cb in infoCallbacks) {
                runCatching { nsd.unregisterServiceInfoCallback(cb as NsdManager.ServiceInfoCallback) }
            }
        }
        infoCallbacks.clear()
        pending.clear()
        lock?.let { if (it.isHeld) it.release() }
        lock = null
        if (hosts.isNotEmpty()) {
            hosts.clear()
            publish()
        }
    }

    private fun resolve(info: NsdServiceInfo) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            val cb = object : NsdManager.ServiceInfoCallback {
                override fun onServiceInfoCallbackRegistrationFailed(errorCode: Int) {}
                override fun onServiceUpdated(serviceInfo: NsdServiceInfo) {
                    if (listener != null) add(serviceInfo, serviceInfo.hostAddresses)
                }

                override fun onServiceLost() = remove(info.serviceName)
                override fun onServiceInfoCallbackUnregistered() {}
            }
            infoCallbacks += cb
            nsd.registerServiceInfoCallback(info, context.mainExecutor, cb)
        } else {
            pending += info
            resolveNext()
        }
    }

    @Suppress("DEPRECATION")
    private fun resolveNext() {
        if (resolving) return
        val info = pending.removeFirstOrNull() ?: return
        resolving = true
        nsd.resolveService(info, object : NsdManager.ResolveListener {
            override fun onResolveFailed(serviceInfo: NsdServiceInfo, errorCode: Int) {
                main.post {
                    resolving = false
                    resolveNext()
                }
            }

            override fun onServiceResolved(serviceInfo: NsdServiceInfo) {
                main.post {
                    resolving = false
                    if (listener != null) add(serviceInfo, listOfNotNull(serviceInfo.host))
                    resolveNext()
                }
            }
        })
    }

    private fun add(info: NsdServiceInfo, addresses: List<InetAddress>) {
        val address = addresses.firstOrNull { it is Inet4Address } ?: addresses.firstOrNull() ?: return
        val attrs = info.attributes
        fun attr(key: String) = attrs[key]?.let { String(it, Charsets.UTF_8) }
        val url = HostAddress.fromService(address.hostAddress.orEmpty(), info.port, attr("path")) ?: return
        hosts[info.serviceName] = Host(info.serviceName, url, attr("v")?.toIntOrNull())
        publish()
    }

    private fun remove(name: String) {
        if (hosts.remove(name) != null) publish()
    }

    private fun publish() = onChange(hosts.values.sortedBy { it.name.lowercase() })

    companion object {
        /** What `pnpm lan` announces (`apps/server/src/advertise.ts`). */
        const val SERVICE_TYPE = "_skullking._tcp"
    }
}
