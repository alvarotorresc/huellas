package app.lostpets.web

import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import android.webkit.ValueCallback
import androidx.activity.ComponentActivity
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts.PickMultipleVisualMedia
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia
import androidx.activity.result.contract.ActivityResultContracts.TakePicture
import androidx.annotation.RequiresApi
import androidx.core.content.FileProvider
import app.lostpets.R
import java.io.File
import java.io.IOException
import java.util.UUID
import java.util.concurrent.Executors

/**
 * The camera of the phone or its photo picker. Neither asks for a permission: the
 * app only ever sees the photo that was taken or chosen.
 */
class PhotoChooser(private val activity: ComponentActivity) {
    private var waiting: ValueCallback<Array<Uri>>? = null
    private var capture: Uri? = null
    private val worker = Executors.newSingleThreadExecutor()

    private val camera = activity.registerForActivityResult(TakePicture()) { taken ->
        deliver(listOfNotNull(capture.takeIf { taken }))
    }
    private val gallery = activity.registerForActivityResult(PickVisualMedia()) { uri ->
        deliver(listOfNotNull(uri))
    }
    private val manyFromGallery = activity.registerForActivityResult(PickMultipleVisualMedia()) { uris ->
        deliver(uris)
    }

    fun choose(callback: ValueCallback<Array<Uri>>, multiple: Boolean) {
        // A field that was left waiting gets nothing, or it would never open again.
        waiting?.onReceiveValue(null)
        waiting = callback
        forgetOldPhotos()
        val options = arrayOf(activity.getString(R.string.photo_camera), activity.getString(R.string.photo_gallery))
        AlertDialog.Builder(activity)
            .setTitle(R.string.photo_title)
            .setItems(options) { _, which -> if (which == 0) takePhoto() else pick(multiple) }
            .setOnCancelListener { deliver(emptyList()) }
            .show()
    }

    private fun takePhoto() {
        val uri = shareable(newPhoto())
        capture = uri
        try {
            camera.launch(uri)
        } catch (_: ActivityNotFoundException) {
            deliver(emptyList())
        }
    }

    private fun pick(multiple: Boolean) {
        val images = PickVisualMediaRequest(PickVisualMedia.ImageOnly)
        if (multiple) manyFromGallery.launch(images) else gallery.launch(images)
    }

    /** Hands the photos to the page, made smaller first: a cheap phone runs out of memory. */
    private fun deliver(uris: List<Uri>) {
        val callback = waiting ?: return
        waiting = null
        if (uris.isEmpty()) {
            callback.onReceiveValue(null)
            return
        }
        worker.execute {
            val photos = uris.map { if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) shrink(it) else it }
            activity.runOnUiThread { callback.onReceiveValue(photos.toTypedArray()) }
        }
    }

    /** Also turns it upright, into JPEG, and without what the camera wrote inside. */
    @RequiresApi(Build.VERSION_CODES.P)
    private fun shrink(uri: Uri): Uri = try {
        val source = ImageDecoder.createSource(activity.contentResolver, uri)
        val bitmap = ImageDecoder.decodeBitmap(source) { decoder, info, _ ->
            val (width, height) = PhotoSize.fit(info.size.width, info.size.height)
            decoder.setTargetSize(width, height)
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        }
        val file = newPhoto()
        file.outputStream().use { bitmap.compress(Bitmap.CompressFormat.JPEG, QUALITY, it) }
        bitmap.recycle()
        shareable(file)
    } catch (_: IOException) {
        // The page then says that it cannot read it, or reads the original.
        uri
    }

    private fun folder() = File(activity.cacheDir, "photos").apply { mkdirs() }

    private fun newPhoto() = File(folder(), "${UUID.randomUUID()}.jpg")

    private fun shareable(file: File): Uri =
        FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", file)

    private fun forgetOldPhotos() {
        val limit = System.currentTimeMillis() - KEPT_MS
        folder().listFiles()?.filter { it.lastModified() < limit }?.forEach { it.delete() }
    }

    private companion object {
        const val QUALITY = 90
        const val KEPT_MS = 60 * 60 * 1000L
    }
}
