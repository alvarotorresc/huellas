package app.lostpets.push

import android.annotation.SuppressLint
import app.lostpets.BuildConfig
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/**
 * Runs for every message, also with the app closed. It shows the message itself
 * and then says that it arrived. A new registration is read and handed to the API
 * the next time the app is opened, so nothing is done when it changes.
 */
@SuppressLint("MissingFirebaseInstanceTokenRefresh")
class PushService : FirebaseMessagingService() {
    override fun onMessageReceived(remoteMessage: RemoteMessage) {
        val origins = listOf(BuildConfig.WEB_URL, "https://${BuildConfig.DOMAIN}")
        val message = PushMessage.from(remoteMessage.data, origins) ?: return
        // This already runs off the main thread, and the system waits for it.
        if (Notifications.show(this, message)) Acknowledgement.send(BuildConfig.API_URL, message)
    }
}
