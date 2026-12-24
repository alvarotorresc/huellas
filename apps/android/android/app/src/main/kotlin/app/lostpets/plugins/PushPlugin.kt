package app.lostpets.plugins

import android.Manifest
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings
import androidx.core.content.edit
import app.lostpets.push.Notifications
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging

@CapacitorPlugin(
    name = "Push",
    permissions = [Permission(alias = PushPlugin.ALIAS, strings = [Manifest.permission.POST_NOTIFICATIONS])],
)
class PushPlugin : Plugin() {
    /** Without the file of a Firebase project the app has no push, and says so. */
    private val configured get() = FirebaseApp.getApps(context).isNotEmpty()
    private val preferences get() = context.getSharedPreferences("push", Context.MODE_PRIVATE)
    private var subscribed
        get() = preferences.getBoolean(SUBSCRIBED, false)
        set(value) = preferences.edit { putBoolean(SUBSCRIBED, value) }

    private val asks get() = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU

    @PluginMethod
    fun status(call: PluginCall) {
        call.resolve(JSObject().put("state", state()))
    }

    private fun state(): String {
        if (!configured) return "unsupported"
        val permission = if (asks) getPermissionState(ALIAS) else PermissionState.GRANTED
        return PushState.of(permission == PermissionState.DENIED, permission == PermissionState.GRANTED, Notifications.allowed(context), subscribed)
    }

    /** Asks for the permission if it can still be asked, and registers the phone. */
    @PluginMethod
    fun subscribe(call: PluginCall) {
        if (!configured) return answer(call, null)
        if (asks && getPermissionState(ALIAS) != PermissionState.GRANTED) {
            requestPermissionForAlias(ALIAS, call, "permissionAnswered")
        } else {
            register(call)
        }
    }

    @PermissionCallback
    private fun permissionAnswered(call: PluginCall) {
        if (getPermissionState(ALIAS) == PermissionState.GRANTED) register(call) else answer(call, null)
    }

    @PluginMethod
    fun current(call: PluginCall) {
        if (configured && subscribed && Notifications.allowed(context)) register(call) else answer(call, null)
    }

    @Suppress("DEPRECATION") // See `register`.
    @PluginMethod
    fun unsubscribe(call: PluginCall) {
        subscribed = false
        if (configured) FirebaseMessaging.getInstance().deleteToken()
        call.resolve()
    }

    @PluginMethod
    fun openSettings(call: PluginCall) {
        val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
            .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
        activity.startActivity(intent)
        call.resolve()
    }

    /**
     * Firebase is moving from registration tokens to installation ids. The API
     * sends to tokens, so both change together.
     */
    @Suppress("DEPRECATION")
    private fun register(call: PluginCall) {
        if (!Notifications.allowed(context)) return answer(call, null)
        FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
            if (task.isSuccessful) {
                subscribed = true
                answer(call, task.result)
            } else {
                // Without Play services, or without a connection.
                call.reject("UNAVAILABLE")
            }
        }
    }

    private fun answer(call: PluginCall, token: String?) {
        call.resolve(JSObject().put("token", token))
    }

    internal companion object {
        const val ALIAS = "notifications"
        private const val SUBSCRIBED = "subscribed"
    }
}
