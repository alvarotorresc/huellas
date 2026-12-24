package app.lostpets.web

import android.content.res.AssetManager
import android.net.Uri
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import com.getcapacitor.Bridge
import com.getcapacitor.BridgeWebViewClient
import java.io.IOException

class StaticExportClient(
    private val bridge: Bridge,
    private val assets: AssetManager,
    private val drawn: () -> Unit,
) : BridgeWebViewClient(bridge) {

    override fun onPageCommitVisible(view: WebView, url: String) {
        super.onPageCommitVisible(view, url)
        drawn()
    }

    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
        super.shouldInterceptRequest(view, page(request))

    private fun page(request: WebResourceRequest): WebResourceRequest {
        val url = request.url
        if (url.host != bridge.host) return request
        val file = StaticRoutes.fileFor(url.path.orEmpty(), ::isPackaged) ?: return request
        return object : WebResourceRequest by request {
            override fun getUrl(): Uri = url.buildUpon().path(file).build()
        }
    }

    private fun isPackaged(file: String): Boolean = try {
        assets.open("${Bridge.DEFAULT_WEB_ASSET_DIR}/$file").close()
        true
    } catch (_: IOException) {
        false
    }
}
