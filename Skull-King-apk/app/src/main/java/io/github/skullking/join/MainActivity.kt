package io.github.skullking.join

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.inputmethod.EditorInfo
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanOptions

/** Find a game: hosts announced on the network, a QR scan, a typed address, or a recent host. */
class MainActivity : ComponentActivity() {
    private lateinit var discovery: HostDiscovery
    private lateinit var recent: RecentHosts
    private lateinit var found: LinearLayout
    private lateinit var foundStatus: TextView
    private lateinit var address: EditText

    private val giveUp = Runnable { foundStatus.setText(R.string.none_found) }

    private val scan = registerForActivityResult(ScanContract()) { result ->
        val text = result.contents ?: return@registerForActivityResult // cancelled
        val url = HostAddress.fromQr(text)
        if (url == null) toast(R.string.bad_qr) else open(Host(HostAddress.label(url), url))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        fitSystemBars(findViewById(R.id.root))

        recent = RecentHosts(this)
        found = findViewById(R.id.found)
        foundStatus = findViewById(R.id.found_status)
        address = findViewById(R.id.address)
        discovery = HostDiscovery(this, ::showFound)

        findViewById<Button>(R.id.scan).setOnClickListener {
            scan.launch(
                ScanOptions()
                    .setDesiredBarcodeFormats(ScanOptions.QR_CODE)
                    .setPrompt(getString(R.string.scan))
                    .setBeepEnabled(false)
                    .setOrientationLocked(false),
            )
        }
        findViewById<Button>(R.id.join).setOnClickListener { joinTyped() }
        address.setOnEditorActionListener { _, action, _ ->
            (action == EditorInfo.IME_ACTION_GO).also { if (it) joinTyped() }
        }
    }

    override fun onStart() {
        super.onStart()
        showFound(emptyList())
        foundStatus.setText(R.string.searching)
        foundStatus.postDelayed(giveUp, SEARCH_HINT_MS)
        discovery.start()
        showRecent()
    }

    override fun onStop() {
        foundStatus.removeCallbacks(giveUp)
        discovery.stop()
        super.onStop()
    }

    private fun joinTyped() {
        val url = HostAddress.fromInput(address.text.toString())
        if (url == null) {
            address.error = getString(R.string.bad_address)
            return
        }
        open(Host(HostAddress.label(url), url))
    }

    private fun open(host: Host) {
        recent.add(host.copy(url = HostAddress.withoutFragment(host.url), version = null))
        startActivity(GameActivity.intent(this, host.url))
    }

    private fun showFound(hosts: List<Host>) {
        found.removeAllViews()
        for (h in hosts) {
            val mismatch = h.version != null && h.version != BuildConfig.PROTOCOL_VERSION
            val detail = HostAddress.label(h.url) +
                if (mismatch) " · ${getString(R.string.version_mismatch)}" else ""
            found.addView(row(h.name, detail) { open(h) })
        }
        foundStatus.visibility = if (hosts.isEmpty()) View.VISIBLE else View.GONE
    }

    private fun showRecent() {
        val list = recent.all()
        val container = findViewById<LinearLayout>(R.id.recent)
        container.removeAllViews()
        for (h in list) container.addView(row(h.name, HostAddress.label(h.url)) { open(h) })
        findViewById<View>(R.id.recent_label).visibility =
            if (list.isEmpty()) View.GONE else View.VISIBLE
    }

    private fun row(name: String, detail: String, onClick: () -> Unit): View {
        val v = LayoutInflater.from(this).inflate(R.layout.row_host, found, false)
        v.findViewById<TextView>(R.id.name).text = name
        v.findViewById<TextView>(R.id.detail).text = detail
        v.setOnClickListener { onClick() }
        return v
    }

    private fun toast(id: Int) = Toast.makeText(this, id, Toast.LENGTH_SHORT).show()

    /** Draw edge to edge (required from Android 15) and keep content clear of bars and keyboard. */
    private fun fitSystemBars(root: View) {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime(),
            )
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
    }

    companion object {
        private const val SEARCH_HINT_MS = 4000L
    }
}
