package app.lostpets.plugins

/** The keystore of a phone fails now and then, and answers a moment later. */
fun <T> insisting(tries: Int = 3, pause: () -> Unit = { Thread.sleep(150) }, step: () -> T): T {
    repeat(tries - 1) {
        runCatching(step).onSuccess { return it }
        pause()
    }
    return step()
}
