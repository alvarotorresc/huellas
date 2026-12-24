package app.lostpets.web

/**
 * The web is a static export: the page of `/es/report` is the file
 * `es/report.html`. Capacitor alone answers any address without an extension
 * with the home page, which a full load of another screen must not get.
 */
object StaticRoutes {
    /** The screen to open again, only if it is one of the application's own. */
    fun pageToReopen(saved: String?, app: String): String? =
        saved?.takeIf { it.startsWith("${app.trimEnd('/')}/") }

    fun fileFor(path: String, exists: (String) -> Boolean): String? {
        val trimmed = path.trim('/')
        if (trimmed.isEmpty() || trimmed.substringAfterLast('/').contains('.')) return null
        val file = "$trimmed.html"
        return if (trimmed.split('/').none { it == ".." } && exists(file)) "/$file" else null
    }
}
