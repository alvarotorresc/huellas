package app.lostpets

import app.lostpets.plugins.Area
import app.lostpets.plugins.Capture
import app.lostpets.plugins.PushState
import app.lostpets.plugins.Sealer
import app.lostpets.plugins.Vibration
import app.lostpets.web.PhotoSize
import java.util.Base64
import javax.crypto.KeyGenerator
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.assertFalse
import org.junit.Test

class PluginLogicTest {
    private fun newKey() = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()

    @Test
    fun `seals a secret so that only its key opens it, differently every time`() {
        val key = newKey()
        val sealer = Sealer { key }

        val sealed = sealer.seal("a-session-token")

        assertFalse(String(Base64.getDecoder().decode(sealed)).contains("a-session-token"))
        assertNotEquals(sealed, sealer.seal("a-session-token"))
        assertEquals("a-session-token", sealer.open(sealed))
    }

    @Test
    fun `gives nothing back for a value that was changed or whose key is gone`() {
        val key = newKey()
        val sealed = Sealer { key }.seal("a-session-token")
        val other = newKey()
        val changed = Base64.getDecoder().decode(sealed).also { it[it.lastIndex] = (it.last() + 1).toByte() }

        assertNull(Sealer { other }.open(sealed))
        assertNull(Sealer { key }.open(Base64.getEncoder().encodeToString(changed)))
        assertNull(Sealer { key }.open("not sealed at all"))
        assertNull(Sealer { key }.open(""))
    }

    @Test
    fun `starts a vibration with no wait and refuses one that would not stop`() {
        assertArrayEquals(longArrayOf(0, 40, 90, 40), Vibration.timings(listOf(40, 90, 40)))
        assertNull(Vibration.timings(emptyList()))
        assertNull(Vibration.timings(listOf(5000)))
        assertNull(Vibration.timings(listOf(10, 0)))
        assertNull(Vibration.timings(List(20) { 10 }))
    }

    @Test
    fun `says how notifications stand`() {
        assertEquals("ask", PushState.of(refused = false, granted = false, enabled = true, subscribed = false))
        assertEquals("ask", PushState.of(refused = false, granted = true, enabled = true, subscribed = false))
        assertEquals("on", PushState.of(refused = false, granted = true, enabled = true, subscribed = true))
        assertEquals("denied", PushState.of(refused = true, granted = false, enabled = false, subscribed = false))
        assertEquals("denied", PushState.of(refused = false, granted = true, enabled = false, subscribed = true))
    }

    @Test
    fun `takes the part of the window that the page asked for, cut to what shows`() {
        val origin = intArrayOf(0, 100)

        assertEquals(Area(20, 120, 220, 420), Capture.area(listOf(10.0, 10.0, 100.0, 150.0), 2f, origin, 1000, 2000))
        assertEquals(Area(0, 100, 1000, 400), Capture.area(listOf(-5.0, -5.0, 800.0, 155.0), 2f, origin, 1000, 2000))
        assertNull(Capture.area(listOf(0.0, 2000.0, 10.0, 10.0), 2f, origin, 1000, 2000))
    }

    @Test
    fun `reads dark icons on the light colours of the web and light ones on the dark`() {
        assertTrue(Capture.isLight(0xFFFFF6F3.toInt()))
        assertTrue(Capture.isLight(0xFFFF937F.toInt()))
        assertFalse(Capture.isLight(0xFF22050F.toInt()))
        assertFalse(Capture.isLight(0xFF430A1D.toInt()))
    }

    @Test
    fun `makes a large photo smaller and keeps a small one`() {
        assertEquals(2048 to 1536, PhotoSize.fit(4000, 3000))
        assertEquals(1536 to 2048, PhotoSize.fit(3000, 4000))
        assertEquals(800 to 600, PhotoSize.fit(800, 600))
        assertEquals(2048 to 1, PhotoSize.fit(100_000, 1))
    }
}
