package app.lostpets.web

import kotlin.math.max
import kotlin.math.roundToInt

/** A photo is never larger than this: the page makes it smaller still before sending it. */
object PhotoSize {
    const val MAX_SIDE = 2048

    fun fit(width: Int, height: Int): Pair<Int, Int> {
        val scale = minOf(1.0, MAX_SIDE.toDouble() / max(width, height))
        return max(1, (width * scale).roundToInt()) to max(1, (height * scale).roundToInt())
    }
}
