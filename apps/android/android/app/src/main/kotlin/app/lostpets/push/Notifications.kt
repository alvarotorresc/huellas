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
    /** The notification that was tapped, and the group it was in. */
    private const val PRESSED = "app.lostpets.push.PRESSED"
    private const val PRESSED_GROUP = "app.lostpets.push.PRESSED_GROUP"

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

        val notification = builder(context, message.channel)
            .setContentTitle(message.title)
            .setContentText(message.body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(message.body))
            .setContentIntent(opening(context, message, message.url, message.notificationId))
            .setAutoCancel(true)
        message.actions.forEachIndexed { index, action ->
            val press = opening(context, message, action.url, "${message.notificationId}:$index")
            notification.addAction(0, action.title, press)
        }
        manager.notify(message.tag, 0, notification.build())
        manager.notify(group(message.channel), 0, summary(context, message.channel))
        return true
    }

    /**
     * A button does not take its notification away by itself, and the summary of
     * a group must not stay once nothing is under it.
     */
    fun dismiss(context: Context, intent: Intent) {
        val tag = intent.getStringExtra(PRESSED) ?: return
        val group = intent.getStringExtra(PRESSED_GROUP) ?: return
        intent.removeExtra(PRESSED)
        val manager = NotificationManagerCompat.from(context)
        manager.cancel(tag, 0)
        val others = manager.activeNotifications.filter {
            it.notification.group == group && it.tag != tag && it.tag != group
        }
        if (others.isEmpty()) manager.cancel(group, 0)
    }

    private fun builder(context: Context, channel: Channel) =
        NotificationCompat.Builder(context, channel.id)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(ContextCompat.getColor(context, R.color.brand_garnet))
            .setGroup(group(channel))

    private fun group(channel: Channel) = "group:${channel.id}"

    /** What the notifications of one channel fold under. Each still rings on its own. */
    private fun summary(context: Context, channel: Channel) = builder(context, channel)
        .setContentTitle(context.getString(channel.label))
        .setGroupSummary(true)
        .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
        .setAutoCancel(true)
        .build()

    /** The same kind of intent as a link of an email, so that one path opens both. */
    private fun opening(
        context: Context,
        message: PushMessage,
        url: String?,
        request: String,
    ): PendingIntent {
        val intent = Intent(context, MainActivity::class.java)
            .setAction(Intent.ACTION_VIEW)
            .putExtra(PRESSED, message.tag)
            .putExtra(PRESSED_GROUP, group(message.channel))
        url?.let { intent.data = it.toUri() }
        return PendingIntent.getActivity(
            context,
            request.hashCode(),
            intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
    }
}
