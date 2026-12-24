package app.lostpets.plugins

/** How notifications stand, in the words the page understands. */
object PushState {
    fun of(refused: Boolean, granted: Boolean, enabled: Boolean, subscribed: Boolean): String = when {
        refused -> "denied"
        // Allowed once and turned off later, from the settings of the phone.
        granted && !enabled -> "denied"
        granted && subscribed -> "on"
        else -> "ask"
    }
}
