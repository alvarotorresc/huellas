package app.lostpets

import app.lostpets.web.StaticRoutes
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class StaticRoutesTest {
    private val packaged = setOf("es.html", "es/report.html", "e.html", "n.html", "es/report/poster.html")

    private fun fileFor(path: String) = StaticRoutes.fileFor(path, packaged::contains)

    @Test
    fun `serves each screen with its own page`() {
        assertEquals("/es.html", fileFor("/es"))
        assertEquals("/e.html", fileFor("/e"))
        assertEquals("/es/report.html", fileFor("/es/report"))
        assertEquals("/es/report/poster.html", fileFor("/es/report/poster/"))
    }

    @Test
    fun `leaves the home page, the files and the unknown to Capacitor`() {
        assertNull(fileFor("/"))
        assertNull(fileFor("/es/report.txt"))
        assertNull(fileFor("/_next/static/chunks/app.js"))
        assertNull(fileFor("/es/nothing"))
        assertNull(StaticRoutes.fileFor("/es/../e") { true })
    }
}
