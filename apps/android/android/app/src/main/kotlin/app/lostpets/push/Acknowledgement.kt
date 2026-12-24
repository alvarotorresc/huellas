package app.lostpets.push

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** Tells the API that a message was shown, so that the email that backs it is not sent. */
object Acknowledgement {
    private const val TIMEOUT_MS = 8_000

    /** Tried once. Without an answer the email goes out, which is the safe side. */
    fun send(apiUrl: String, message: PushMessage): Boolean = try {
        val connection = URL(URL(apiUrl), "/api/v1/push-acks").openConnection() as HttpURLConnection
        try {
            connection.requestMethod = "POST"
            connection.connectTimeout = TIMEOUT_MS
            connection.readTimeout = TIMEOUT_MS
            connection.instanceFollowRedirects = false
            connection.doOutput = true
            connection.setRequestProperty("Content-Type", "application/json")
            connection.outputStream.use { it.write(message.acknowledgement().toByteArray()) }
            connection.responseCode in 200..299
        } finally {
            connection.disconnect()
        }
    } catch (_: IOException) {
        false
    }
}
