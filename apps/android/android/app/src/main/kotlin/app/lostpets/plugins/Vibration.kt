package app.lostpets.plugins

object Vibration {
    private const val MAX_STEPS = 16
    private const val MAX_MS = 1000

    /** The pattern of the page starts vibrating; the one of Android starts with a wait. */
    fun timings(pattern: List<Int>): LongArray? {
        if (pattern.isEmpty() || pattern.size > MAX_STEPS || pattern.any { it !in 1..MAX_MS }) return null
        return longArrayOf(0) + LongArray(pattern.size) { pattern[it].toLong() }
    }
}
