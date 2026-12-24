package app.lostpets.plugins

import kotlin.math.roundToInt

/** A part of the window, in its pixels. */
data class Area(val left: Int, val top: Int, val right: Int, val bottom: Int)

object Capture {
    /** `part` is x, y, width and height in CSS pixels, cut to what the page shows. */
    fun area(part: List<Double>, density: Float, origin: IntArray, width: Int, height: Int): Area? {
        val (x, y, w, h) = part.map { (it * density).roundToInt() }
        val left = x.coerceIn(0, width)
        val top = y.coerceIn(0, height)
        val right = (x + w).coerceIn(0, width)
        val bottom = (y + h).coerceIn(0, height)
        if (right <= left || bottom <= top) return null
        return Area(origin[0] + left, origin[1] + top, origin[0] + right, origin[1] + bottom)
    }

    /** Whether dark icons read better than light ones on a colour. */
    fun isLight(color: Int): Boolean {
        val red = color shr 16 and 0xFF
        val green = color shr 8 and 0xFF
        val blue = color and 0xFF
        return 0.299 * red + 0.587 * green + 0.114 * blue > 140
    }
}
