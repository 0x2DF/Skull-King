package io.github.skullking.join

import android.annotation.SuppressLint
import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.addCallback
import androidx.core.view.ViewCompat
import androidx.core.view.isVisible
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader

/**
 * The game itself, full screen. On the LAN it is the host's web app, loaded from the PC every time
 * so it always matches the server. In single player it is the page bundled into the app, which
 * runs the game by itself. Links to anywhere else open in the browser.
 */
class GameActivity : ComponentActivity() {
    private lateinit var web: WebView
    private lateinit var loading: View
    private lateinit var error: View
    private lateinit var start: String
    private var origin: String? = null
    private val assetHandler by lazy { WebViewAssetLoader.AssetsPathHandler(this) }
    private var failed = false
    private var safeTopPx = 0
    /** Served from the page bundled into the app: single player, and How to play. */
    private var solo = false
    private var lesson = false

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        lesson = intent.getBooleanExtra(EXTRA_LESSON, false)
        solo = lesson || intent.getBooleanExtra(EXTRA_SOLO, false)
        start = when {
            lesson -> LESSON_URL
            solo -> SOLO_URL
            else -> intent.getStringExtra(EXTRA_URL) ?: return finish()
        }
        origin = HostAddress.origin(start)

        setContentView(R.layout.activity_game)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        immersive()

        web = findViewById(R.id.web)
        loading = findViewById(R.id.loading)
        error = findViewById(R.id.error)

        // The page draws all the way to the top so its own top bar fills the space by the camera.
        // It learns how much to leave from --safe-top (see applySafeTop). Sides stay clear of a
        // landscape cutout, and the bottom rises with the keyboard (adjustResize can't here).
        ViewCompat.setOnApplyWindowInsetsListener(findViewById(android.R.id.content)) { v, insets ->
            val cutout = insets.getInsets(WindowInsetsCompat.Type.displayCutout())
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            v.setPadding(cutout.left, 0, cutout.right, maxOf(ime.bottom, cutout.bottom))
            safeTopPx = cutout.top
            applySafeTop()
            insets
        }

        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true // name, sound setting
            mediaPlaybackRequiresUserGesture = false // card and turn sounds
        }
        // The page's sound button also mutes the menu music (see sound.ts).
        web.addJavascriptInterface(PageBridge(applicationContext), "skullKingApp")
        CookieManager.getInstance().setAcceptCookie(true) // the session cookie keeps your seat
        web.webViewClient = Client()

        findViewById<Button>(R.id.reconnect).setOnClickListener { reconnect() }
        findViewById<Button>(R.id.back_to_list).setOnClickListener { finish() }
        onBackPressedDispatcher.addCallback(this) {
            when {
                error.isVisible || lesson -> finish() // no game to lose
                web.canGoBack() -> web.goBack()
                else -> confirmLeave()
            }
        }

        if (savedInstanceState == null || web.restoreState(savedInstanceState) == null) {
            web.loadUrl(start)
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        if (::web.isInitialized) web.saveState(outState)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) immersive()
    }

    override fun onResume() {
        super.onResume()
        web.onResume()
    }

    override fun onPause() {
        web.onPause()
        CookieManager.getInstance().flush()
        super.onPause()
    }

    override fun onDestroy() {
        if (::web.isInitialized) web.destroy()
        super.onDestroy()
    }

    private fun reconnect() {
        failed = false
        error.isVisible = false
        // Back to the page that failed, room code and all; the server gives the seat back.
        val o = origin
        val current = web.url?.takeIf { o != null && HostAddress.sameOrigin(it, o) }
        web.loadUrl(current ?: start)
    }

    /** [detail] is what the WebView reported, shown small so a failure can be told apart. */
    /** Tell the page how far the camera cutout reaches, in CSS pixels (which are dp). */
    private fun applySafeTop() {
        if (!::web.isInitialized) return
        val css = safeTopPx / resources.displayMetrics.density
        web.evaluateJavascript(
            "document.documentElement.style.setProperty('--safe-top', '${css}px')",
            null,
        )
    }

    private fun showError(detail: String) {
        findViewById<TextView>(R.id.error_code).text = "$detail\n$start"
        failed = true
        loading.isVisible = false
        error.isVisible = true
    }

    private fun confirmLeave() {
        AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert)
            .setTitle(R.string.leave_title)
            .setMessage(if (solo) R.string.leave_body_solo else R.string.leave_body)
            .setPositiveButton(R.string.leave) { _, _ -> finish() }
            .setNegativeButton(R.string.stay, null)
            .show()
    }

    private fun immersive() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            hide(WindowInsetsCompat.Type.systemBars())
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
    }

    /** All the page can do to the app: any host's page on the LAN sees this too. */
    private class PageBridge(private val context: Context) {
        @JavascriptInterface
        fun setSound(on: Boolean) = MenuMusic.setSoundOn(context, on)
    }

    private inner class Client : WebViewClient() {
        // Serves the bundled page over https, so its scripts load as they would from a server.
        private val bundled = WebViewAssetLoader.Builder()
            .addPathHandler("/") { path -> assetHandler.handle("solo/$path") }
            .build()

        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
            if (solo) bundled.shouldInterceptRequest(request.url) else null

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            if (solo && request.url.toString() == MENU_URL) {
                finish()
                return true
            }
            val o = origin ?: return false
            if (HostAddress.sameOrigin(request.url.toString(), o)) return false
            runCatching { startActivity(Intent(Intent.ACTION_VIEW, request.url)) }
            return true
        }

        override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
            loading.isVisible = true
        }

        override fun onPageFinished(view: WebView, url: String?) {
            applySafeTop()
            loading.isVisible = false
            if (!failed) error.isVisible = false
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, err: WebResourceError) {
            if (request.isForMainFrame) showError("${err.description} (${err.errorCode})")
        }

        override fun onReceivedHttpError(
            view: WebView,
            request: WebResourceRequest,
            response: WebResourceResponse,
        ) {
            if (request.isForMainFrame && response.statusCode >= 500) showError("HTTP ${response.statusCode}")
        }
    }

    companion object {
        private const val EXTRA_URL = "url"
        private const val EXTRA_SOLO = "solo"
        private const val EXTRA_LESSON = "lesson"
        private const val SOLO_URL = "https://${WebViewAssetLoader.DEFAULT_DOMAIN}/solo.html"

        /** The bundled page teaches the game at this address (see solo/main.tsx). */
        private const val LESSON_URL = "$SOLO_URL#how-to-play"

        /** The lobby's leave button and How to play's close button go here. */
        private const val MENU_URL = "skullking://menu"

        fun soloIntent(context: Context): Intent =
            Intent(context, GameActivity::class.java).putExtra(EXTRA_SOLO, true)

        fun lessonIntent(context: Context): Intent =
            Intent(context, GameActivity::class.java).putExtra(EXTRA_LESSON, true)

        fun intent(context: Context, url: String): Intent =
            Intent(context, GameActivity::class.java).putExtra(EXTRA_URL, url)
    }
}
