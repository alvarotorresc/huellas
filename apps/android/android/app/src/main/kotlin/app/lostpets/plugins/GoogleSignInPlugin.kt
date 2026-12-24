package app.lostpets.plugins

import android.os.CancellationSignal
import androidx.core.content.ContextCompat
import androidx.credentials.CredentialManager
import androidx.credentials.CredentialManagerCallback
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetCredentialResponse
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential

/** "Sign in with Google" with the accounts of the phone. The API checks the token. */
@CapacitorPlugin(name = "GoogleSignIn")
class GoogleSignInPlugin : Plugin() {
    @PluginMethod
    fun signIn(call: PluginCall) {
        val clientId = call.getString("clientId") ?: return call.reject("clientId")
        val nonce = call.getString("nonce") ?: return call.reject("nonce")
        val option = GetSignInWithGoogleOption.Builder(clientId).setNonce(nonce).build()
        CredentialManager.create(context).getCredentialAsync(
            activity,
            GetCredentialRequest.Builder().addCredentialOption(option).build(),
            CancellationSignal(),
            ContextCompat.getMainExecutor(context),
            object : CredentialManagerCallback<GetCredentialResponse, GetCredentialException> {
                override fun onResult(result: GetCredentialResponse) {
                    val credential = result.credential
                    if (credential is CustomCredential &&
                        credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
                    ) {
                        val idToken = GoogleIdTokenCredential.createFrom(credential.data).idToken
                        call.resolve(JSObject().put("idToken", idToken))
                    } else {
                        call.reject("UNAVAILABLE")
                    }
                }

                override fun onError(e: GetCredentialException) {
                    // Closing the sheet is an answer, not a failure.
                    when (e) {
                        is GetCredentialCancellationException ->
                            call.resolve(JSObject().put("idToken", null as String?))
                        // A phone without a Google account: the email still works.
                        is NoCredentialException -> call.reject("NO_ACCOUNT")
                        else -> call.reject("UNAVAILABLE")
                    }
                }
            },
        )
    }
}
