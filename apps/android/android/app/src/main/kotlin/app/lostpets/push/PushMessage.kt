package app.lostpets.push

import java.net.URI
import java.util.UUID
import org.json.JSONArray
import org.json.JSONObject

/** A button of a notification, which only opens a screen. */
data class PushAction(val title: String, val url: String)

/**
 * What the API sends: a data message with `notificationId`, `title`, `body`,
 * `url`, `actions`, `tag`, `kind` and the `token` that proves it arrived.
 */
data class PushMessage(
    val notificationId: String,
    val title: String,
    val body: String,
    val url: String?,
    val tag: String,
    val token: String,
    val kind: String? = null,
    val actions: List<PushAction> = emptyList(),
) {
    /**
     * The one the API names. Without one the tag says it: a critical message is
     * tagged with its own id, so that none replaces another, and the rest are
     * tagged `KEY:entity`.
     */
    val channel: Channel
        get() = Channel.entries.firstOrNull { it.id == kind } ?: when {
            tag == notificationId -> Channel.URGENT
            tag.startsWith("ZONE_") -> Channel.NEARBY
            else -> Channel.UPDATES
        }

    fun acknowledgement(): String =
        JSONObject().put("notificationId", notificationId).put("token", token).toString()

    companion object {
        /** `null` for anything that is not a whole message of ours. */
        fun from(data: Map<String, String>, origins: List<String>): PushMessage? {
            fun text(name: String) = data[name]?.takeIf { it.isNotBlank() }
            val notificationId = text("notificationId")?.takeIf(::isId) ?: return null
            return PushMessage(
                notificationId = notificationId,
                title = text("title") ?: return null,
                body = text("body") ?: return null,
                url = text("url")?.takeIf { isOurs(it, origins) },
                tag = text("tag") ?: return null,
                token = text("token")?.takeIf { it.length <= MAX_TOKEN } ?: return null,
                kind = text("kind"),
                actions = actionsOf(text("actions"), origins),
            )
        }

        private const val MAX_TOKEN = 200
        private const val MAX_ACTIONS = 2

        /** The buttons that can be read and lead to the product; the rest are left out. */
        private fun actionsOf(json: String?, origins: List<String>): List<PushAction> {
            val list = runCatching { JSONArray(json ?: "[]") }.getOrNull() ?: return emptyList()
            return (0 until list.length()).mapNotNull { index ->
                val entry = list.optJSONObject(index) ?: return@mapNotNull null
                val title = entry.optString("title").takeIf { it.isNotBlank() }
                val url = entry.optString("url").takeIf { isOurs(it, origins) }
                if (title == null || url == null) null else PushAction(title, url)
            }.take(MAX_ACTIONS)
        }

        private fun isId(value: String) = runCatching { UUID.fromString(value) }.isSuccess

        /** Only an address of the product is ever opened from a notification. */
        fun isOurs(url: String, origins: List<String>): Boolean {
            val address = runCatching { URI(url) }.getOrNull() ?: return false
            if (address.rawUserInfo != null) return false
            return origins.any {
                val origin = URI(it)
                origin.scheme == address.scheme && origin.rawAuthority == address.rawAuthority
            }
        }
    }
}
