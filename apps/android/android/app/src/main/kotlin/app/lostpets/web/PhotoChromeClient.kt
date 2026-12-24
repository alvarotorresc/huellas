package app.lostpets.web

import android.net.Uri
import android.webkit.ValueCallback
import android.webkit.WebView
import com.getcapacitor.Bridge
import com.getcapacitor.BridgeWebChromeClient

/** A photo field of the page offers the camera and the gallery. */
class PhotoChromeClient(bridge: Bridge, private val chooser: PhotoChooser) :
    BridgeWebChromeClient(bridge) {

    override fun onShowFileChooser(
        webView: WebView,
        filePathCallback: ValueCallback<Array<Uri>>,
        fileChooserParams: FileChooserParams,
    ): Boolean {
        if (fileChooserParams.acceptTypes.none { it.startsWith("image/") }) {
            return super.onShowFileChooser(webView, filePathCallback, fileChooserParams)
        }
        chooser.choose(filePathCallback, fileChooserParams.mode == FileChooserParams.MODE_OPEN_MULTIPLE)
        return true
    }
}
