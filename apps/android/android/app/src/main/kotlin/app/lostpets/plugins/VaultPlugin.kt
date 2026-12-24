package app.lostpets.plugins

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import androidx.core.content.edit
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.security.KeyStore
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

/**
 * Where the session is kept: sealed with a key that never leaves the Keystore of
 * the phone, in preferences that no backup takes.
 */
@CapacitorPlugin(name = "Vault")
class VaultPlugin : Plugin() {
    private val sealer = Sealer(::key)
    private val kept get() = context.getSharedPreferences("vault", Context.MODE_PRIVATE)

    @PluginMethod
    fun get(call: PluginCall) {
        val name = call.getString("name") ?: return call.reject("name")
        guarded(call, { kept.getString(name, null)?.let(sealer::open) }) { value ->
            call.resolve(JSObject().put("value", value))
        }
    }

    @PluginMethod
    fun set(call: PluginCall) {
        val name = call.getString("name") ?: return call.reject("name")
        val value = call.getString("value") ?: return call.reject("value")
        guarded(call, { sealer.seal(value) }) { sealed ->
            kept.edit { putString(name, sealed) }
            call.resolve()
        }
    }

    @PluginMethod
    fun remove(call: PluginCall) {
        val name = call.getString("name") ?: return call.reject("name")
        kept.edit { remove(name) }
        call.resolve()
    }

    /** A phone whose keystore fails must not close the app: the page is told so. */
    private fun <T> guarded(call: PluginCall, step: () -> T, done: (T) -> Unit) {
        runCatching { insisting(step = step) }.onSuccess(done).onFailure { call.reject("KEYSTORE") }
    }

    private fun key(): SecretKey {
        val store = KeyStore.getInstance(KEYSTORE).apply { load(null) }
        (store.getKey(ALIAS, null) as SecretKey?)?.let { return it }
        val spec = KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE)
            .apply { init(spec) }
            .generateKey()
    }

    private companion object {
        const val KEYSTORE = "AndroidKeyStore"
        const val ALIAS = "vault"
    }
}
