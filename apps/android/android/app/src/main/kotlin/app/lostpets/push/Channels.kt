package app.lostpets.push

import android.content.Context
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationManagerCompat
import app.lostpets.R

/** One channel for each kind of news, so that each can be turned down on its own. */
enum class Channel(val id: String, val importance: Int, val label: Int, val about: Int) {
    URGENT(
        "urgent",
        NotificationManagerCompat.IMPORTANCE_HIGH,
        R.string.channel_urgent,
        R.string.channel_urgent_about,
    ),
    UPDATES(
        "updates",
        NotificationManagerCompat.IMPORTANCE_DEFAULT,
        R.string.channel_updates,
        R.string.channel_updates_about,
    ),
    NEARBY(
        "nearby",
        NotificationManagerCompat.IMPORTANCE_DEFAULT,
        R.string.channel_nearby,
        R.string.channel_nearby_about,
    ),
}

object Channels {
    /** The vibration of a sighting, as the design has it, after the silence that starts it. */
    private val SIGHTING = longArrayOf(0, 40, 90, 40)

    /** Creating a channel that exists changes nothing that its owner set. */
    fun create(context: Context) {
        val channels = Channel.entries.map {
            val builder = NotificationChannelCompat.Builder(it.id, it.importance)
                .setName(context.getString(it.label))
                .setDescription(context.getString(it.about))
            if (it == Channel.URGENT) builder.setVibrationPattern(SIGHTING)
            builder.build()
        }
        NotificationManagerCompat.from(context).createNotificationChannelsCompat(channels)
    }
}
