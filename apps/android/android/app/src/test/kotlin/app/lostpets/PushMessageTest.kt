package app.lostpets

import app.lostpets.push.Channel
import app.lostpets.push.PushMessage
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PushMessageTest {
    private val origins = listOf("https://example.org", "http://localhost:3100")
    private val id = "0b5c0f4e-8f5e-4c1a-9a2e-6d6b0a3f2c11"
    private val data = mapOf(
        "notificationId" to id,
        "title" to "Toby: hay un aviso",
        "body" to "Lo han visto en Triana.",
        "url" to "https://example.org/n/$id",
        "tag" to id,
        "token" to "session.proof",
    )

    private fun read(vararg changes: Pair<String, String>) = PushMessage.from(data + changes, origins)

    @Test
    fun `reads the data message the API sends`() {
        val message = read()!!

        assertEquals(id, message.notificationId)
        assertEquals("https://example.org/n/$id", message.url)
    }

    @Test
    fun `acknowledges with the id and the token, and nothing else`() {
        val sent = JSONObject(read()!!.acknowledgement())

        assertEquals(setOf("notificationId", "token"), sent.keys().asSequence().toSet())
        assertEquals("session.proof", sent.getString("token"))
    }

    @Test
    fun `puts a critical message, tagged with its own id, on the urgent channel`() {
        assertEquals(Channel.URGENT, read()!!.channel)
    }

    @Test
    fun `tells the news of a zone from the news of what somebody published`() {
        assertEquals(Channel.NEARBY, read("tag" to "ZONE_NEW_REPORT:abc")!!.channel)
        assertEquals(Channel.NEARBY, read("tag" to "ZONE_QUIET_DIGEST:abc")!!.channel)
        assertEquals(Channel.UPDATES, read("tag" to "REPORT_REMINDER:abc")!!.channel)
    }

    @Test
    fun `takes the channel the API names, whatever the tag says`() {
        assertEquals(Channel.NEARBY, read("kind" to "nearby")!!.channel)
        assertEquals(Channel.UPDATES, read("kind" to "updates")!!.channel)
        assertEquals(Channel.URGENT, read("kind" to "urgent", "tag" to "REPORT_REMINDER:x")!!.channel)
    }

    @Test
    fun `reads the tag when the kind is missing or unknown`() {
        for (kind in listOf("", "later")) {
            assertEquals(Channel.NEARBY, read("kind" to kind, "tag" to "ZONE_NEW_REPORT:x")!!.channel)
            assertEquals(Channel.URGENT, read("kind" to kind)!!.channel)
        }
    }

    @Test
    fun `ignores what is not a whole message`() {
        for (missing in listOf("notificationId", "title", "body", "tag", "token")) {
            assertNull(missing, PushMessage.from(data - missing, origins))
        }
        assertNull(read("notificationId" to "1"))
        assertNull(read("token" to "x".repeat(201)))
        assertNull(read("title" to " "))
    }

    @Test
    fun `drops an address that is not of the product`() {
        for (address in listOf(
            "https://elsewhere.test/n/1",
            "http://example.org/n/1",
            "https://example.org.elsewhere.test/n/1",
            "https://user@example.org/n/1",
            "intent://example.org/n/1",
            "javascript:alert(1)",
            "not an address",
        )) {
            assertNull(address, read("url" to address)!!.url)
        }
        assertNull(PushMessage.from(data - "url", origins)!!.url)
        assertTrue(PushMessage.isOurs("http://localhost:3100/e#c.1", origins))
        assertFalse(PushMessage.isOurs("http://localhost:3101/e", origins))
    }

    private fun buttons(vararg list: Pair<String, String>) = list.joinToString(",", "[", "]") {
        JSONObject().put("title", it.first).put("url", it.second).toString()
    }

    @Test
    fun `reads the buttons, two at most, each with the screen it opens`() {
        val sent = buttons(
            "Ver el anuncio" to "https://example.org/n/$id",
            "Lo he visto" to "https://example.org/es/sighting?report=X-1",
            "Otro" to "https://example.org/es",
        )

        val actions = read("actions" to sent)!!.actions

        assertEquals(listOf("Ver el anuncio", "Lo he visto"), actions.map { it.title })
        assertEquals("https://example.org/es/sighting?report=X-1", actions[1].url)
    }

    @Test
    fun `leaves out a button that leads elsewhere or says nothing`() {
        val sent = buttons(
            "Ver" to "https://elsewhere.test/n/1",
            " " to "https://example.org/n/1",
            "Ver" to "javascript:alert(1)",
        )

        assertTrue(read("actions" to sent)!!.actions.isEmpty())
        for (broken in listOf("not a list", "{}", "[1]")) {
            assertTrue(broken, read("actions" to broken)!!.actions.isEmpty())
        }
        assertTrue(read()!!.actions.isEmpty())
    }
}
