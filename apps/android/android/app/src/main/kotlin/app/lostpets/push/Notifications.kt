package app.lostpets.push

import android.Manifest
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.net.toUri
import app.lostpets.MainActivity
import app.lostpets.R

object Notifications {
    /** Whether this phone lets the app show anything at all. */
    fun allowed(context: Context): Boolean =
        NotificationManagerCompat.from(context).areNotificationsEnabled()

    /** `false` when the person would not see it: then nothing says that it arrived. */
    fun show(context: Context, message: PushMessage): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            return false
        }
        if (!allowed(context)) return false
        Channels.create(context)
        val manager = NotificationManagerCompat.from(context)
        val channel = manager.getNotificationChannelCompat(message.channel.id)
        if (channel?.importance == NotificationManagerCompat.IMPORTANCE_NONE) return false

        val notification = NotificationCompat.Builder(context, message.channel.id)
            .setSmallIcon(R.drawable.ic_mark)
            .setColor(ContextCompat.getColor(context, R.color.brand_garnet))
            .setContentTitle(message.title)
            .setContentText(message.body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(message.body))
            .setContentIntent(opening(context, message))
            .setAutoCancel(true)
            .build()
        manager.notify(message.tag, 0, notification)
        return true
    }

    /** The same kind of intent as a link of an email, so that one path opens both. */
    private fun opening(context: Context, message: PushMessage): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).setAction(Intent.ACTION_VIEW)
        message.url?.let { intent.data = it.toUri() }
        return PendingIntent.getActivity(
            context,
            message.notificationId.hashCode(),
            intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
    }
}
