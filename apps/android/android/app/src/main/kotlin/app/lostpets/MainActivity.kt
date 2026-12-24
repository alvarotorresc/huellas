package app.lostpets

import android.content.Intent
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Bundle
import android.os.SystemClock
import android.view.View
import android.webkit.WebSettings
import androidx.coordinatorlayout.widget.CoordinatorLayout
import androidx.core.splashscreen.SplashScreen
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import app.lostpets.plugins.GoogleSignInPlugin
import app.lostpets.plugins.PushPlugin
import app.lostpets.plugins.ShellPlugin
import app.lostpets.plugins.VaultPlugin
import app.lostpets.push.Channels
import app.lostpets.push.Notifications
import app.lostpets.web.PhotoChooser
import app.lostpets.web.PhotoChromeClient
import app.lostpets.web.StaticExportClient
import app.lostpets.web.StaticRoutes
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    // Registered before the activity starts, as the result of the camera needs.
    private val photos = PhotoChooser(this)
    private var network: ConnectivityManager.NetworkCallback? = null
    private var offlineNotice: OfflineNotice? = null
    private var pageDrawn = false

    override fun onCreate(savedInstanceState: Bundle?) {
        keepSplashUntilDrawn(installSplashScreen())
        forgetOldLink(savedInstanceState)
        listOf(
            ShellPlugin::class.java,
            VaultPlugin::class.java,
            PushPlugin::class.java,
            GoogleSignInPlugin::class.java,
        ).forEach(::registerPlugin)
        super.onCreate(savedInstanceState)
        WindowCompat.enableEdgeToEdge(window)
        Channels.create(this)
        Notifications.dismiss(this, intent)

        // Without a WebView there is no bridge, and Capacitor already says so.
        val bridge = bridge ?: return
        val webView = bridge.webView
        bridge.webViewClient = StaticExportClient(bridge, assets) { pageDrawn = true }
        webView.webChromeClient = PhotoChromeClient(bridge, photos)
        // Below 8 px a WebView rounds up, before enlarging: it would break the
        // small print of the poster, which the page divides by that enlargement.
        webView.settings.minimumFontSize = 1
        webView.settings.minimumLogicalFontSize = 1
        // Development reaches an API without a certificate from a page that has one.
        if (BuildConfig.DEBUG) {
            webView.settings.mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
        }
        val root = webView.parent as CoordinatorLayout
        keepClearOfTheSystem(root)
        offlineNotice = OfflineNotice(root, webView)
        watchConnection()
        // Android may close the app behind the camera: it comes back to the screen
        // it was on, where what was being written is waiting.
        StaticRoutes.pageToReopen(savedInstanceState?.getString(PAGE), bridge.localUrl)
            ?.let(webView::loadUrl)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        bridge?.webView?.url?.let { outState.putString(PAGE, it) }
        super.onSaveInstanceState(outState)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        Notifications.dismiss(this, intent)
    }

    override fun onDestroy() {
        network?.let { getSystemService(ConnectivityManager::class.java).unregisterNetworkCallback(it) }
        network = null
        super.onDestroy()
    }

    /**
     * A WebView is white until its page is drawn, so the splash waits for it. Not
     * for ever: a page that never draws has to be seen to be understood.
     */
    private fun keepSplashUntilDrawn(splash: SplashScreen) {
        val deadline = SystemClock.uptimeMillis() + SPLASH_LIMIT_MS
        splash.setKeepOnScreenCondition { !pageDrawn && SystemClock.uptimeMillis() < deadline }
    }

    /** Coming back from the recent apps must not open the last tapped link again. */
    private fun forgetOldLink(savedInstanceState: Bundle?) {
        val fromRecents = intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0
        if (savedInstanceState != null || fromRecents) intent.data = null
    }

    /**
     * The page never goes under the system bars or the keyboard: the room is taken
     * here, the same on every version of the WebView, and painted by the page.
     */
    private fun keepClearOfTheSystem(root: View) {
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout(),
            )
            val keyboard = insets.getInsets(WindowInsetsCompat.Type.ime())
            view.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, keyboard.bottom))
            WindowInsetsCompat.CONSUMED
        }
    }

    /** Lets the page know when there is no connection, which a WebView does not do. */
    private fun watchConnection() {
        val connectivity = getSystemService(ConnectivityManager::class.java)
        fun tell(online: Boolean) = runOnUiThread {
            bridge?.webView?.setNetworkAvailable(online)
            offlineNotice?.show(!online)
        }
        val callback = object : ConnectivityManager.NetworkCallback() {
            override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) {
                tell(capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET))
            }

            override fun onLost(network: Network) {
                tell(false)
            }
        }
        network = callback
        connectivity.registerDefaultNetworkCallback(callback)
        if (connectivity.activeNetwork == null) tell(false)
    }

    private companion object {
        const val SPLASH_LIMIT_MS = 3_000L
        const val PAGE = "page"
    }
}
