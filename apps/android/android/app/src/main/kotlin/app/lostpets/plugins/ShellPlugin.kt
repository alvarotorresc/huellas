package app.lostpets.plugins

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorFilter
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.drawable.Drawable
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.print.PrintAttributes
import android.print.PrintManager
import android.view.PixelCopy
import android.view.View
import androidx.core.graphics.createBitmap
import androidx.core.graphics.withClip
import androidx.core.view.WindowCompat
import app.lostpets.R
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File
import java.io.IOException

/** What the page asks of the phone itself: the motor, the printer and the screen. */
@CapacitorPlugin(name = "Shell")
class ShellPlugin : Plugin() {
    /** `pattern` is on and off milliseconds; `news` is what arrives, not what was touched. */
    @PluginMethod
    fun vibrate(call: PluginCall) {
        val pattern = call.getArray("pattern")?.toList<Int>().orEmpty()
        val timings = Vibration.timings(pattern) ?: return call.reject("pattern")
        val effect = VibrationEffect.createWaveform(timings, -1)
        val vibrator = vibrator()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val usage = if (call.getBoolean("news", false) == true) {
                VibrationAttributes.USAGE_NOTIFICATION
            } else {
                VibrationAttributes.USAGE_TOUCH
            }
            vibrator.vibrate(effect, VibrationAttributes.createForUsage(usage))
        } else {
            vibrator.vibrate(effect)
        }
        call.resolve()
    }

    private fun vibrator(): Vibrator =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            context.getSystemService(VibratorManager::class.java).defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
        }

    /** The system dialog prints the page as it prints, or saves it as a PDF. */
    @PluginMethod
    fun print(call: PluginCall) {
        activity.runOnUiThread {
            val name = context.getString(R.string.print_job)
            (activity.getSystemService(Context.PRINT_SERVICE) as PrintManager).print(
                name,
                bridge.webView.createPrintDocumentAdapter(name),
                PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build(),
            )
            call.resolve()
        }
    }

    /** A picture of a part of the screen, to share it. In CSS pixels of the page. */
    @PluginMethod
    fun capture(call: PluginCall) {
        val part = listOf("x", "y", "width", "height").map { call.getDouble(it) ?: return call.reject(it) }
        activity.runOnUiThread {
            val webView = bridge.webView
            val origin = IntArray(2).also(webView::getLocationInWindow)
            val area = Capture.area(part, webView.resources.displayMetrics.density, origin, webView.width, webView.height)
                ?: return@runOnUiThread call.reject("area")
            val source = Rect(area.left, area.top, area.right, area.bottom)
            val bitmap = createBitmap(source.width(), source.height())
            PixelCopy.request(activity.window, source, bitmap, { result ->
                if (result == PixelCopy.SUCCESS) save(call, bitmap) else call.reject("capture")
            }, Handler(Looper.getMainLooper()))
        }
    }

    private fun save(call: PluginCall, bitmap: Bitmap) {
        try {
            val folder = File(context.cacheDir, "shared").apply { mkdirs() }
            val file = File(folder, "poster.png")
            file.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
            call.resolve(JSObject().put("uri", Uri.fromFile(file).toString()))
        } catch (_: IOException) {
            call.reject("capture")
        }
    }

    /**
     * Paints what shows around the page, under the system bars, with the colours at
     * its edges, and picks dark or light icons to be read on them.
     */
    @PluginMethod
    fun paint(call: PluginCall) {
        val top = color(call.getString("top")) ?: return call.reject("top")
        val bottom = color(call.getString("bottom")) ?: return call.reject("bottom")
        activity.runOnUiThread {
            val root = bridge.webView.parent as View
            root.background = EdgeColors(root, top, bottom)
            WindowCompat.getInsetsController(activity.window, root).apply {
                isAppearanceLightStatusBars = Capture.isLight(top)
                isAppearanceLightNavigationBars = Capture.isLight(bottom)
            }
            call.resolve()
        }
    }

    private fun color(hex: String?): Int? =
        hex?.takeIf { it.matches(Regex("#[0-9a-fA-F]{6}")) }?.let(Color::parseColor)
}

/**
 * The colour of the top of the page around it, also at the sides of a phone that
 * lies down, and the colour of its foot under it.
 */
private class EdgeColors(private val root: View, private val top: Int, private val bottom: Int) : Drawable() {
    override fun draw(canvas: Canvas) {
        canvas.drawColor(top)
        canvas.withClip(0, root.height - root.paddingBottom, root.width, root.height) { drawColor(bottom) }
    }

    override fun setAlpha(alpha: Int) = Unit

    override fun setColorFilter(filter: ColorFilter?) = Unit

    @Deprecated("Deprecated in Java")
    override fun getOpacity() = PixelFormat.OPAQUE
}
