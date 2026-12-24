package app.lostpets

import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.coordinatorlayout.widget.CoordinatorLayout
import androidx.core.content.ContextCompat
import androidx.core.view.isVisible

/**
 * A line above the page while there is no connection. The page gets smaller to
 * make room for it: nothing is covered and nothing that was written is lost.
 */
class OfflineNotice(root: CoordinatorLayout, private val page: View) {
    private val notice = TextView(root.context).apply {
        setText(R.string.offline)
        setTextAppearance(androidx.appcompat.R.style.TextAppearance_AppCompat_Body1)
        setTextColor(ContextCompat.getColor(context, R.color.notice_text))
        setBackgroundColor(ContextCompat.getColor(context, R.color.notice_background))
        val space = resources.getDimensionPixelSize(R.dimen.notice_space)
        setPadding(space, space, space, space)
        accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        isVisible = false
    }

    init {
        root.addView(notice, CoordinatorLayout.LayoutParams(MATCH, ViewGroup.LayoutParams.WRAP_CONTENT))
        notice.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> makeRoom() }
    }

    fun show(offline: Boolean) {
        notice.isVisible = offline
        if (!offline) makeRoom()
    }

    private fun makeRoom() {
        val needed = if (notice.isVisible) notice.height else 0
        val params = page.layoutParams as ViewGroup.MarginLayoutParams
        if (params.topMargin == needed) return
        params.topMargin = needed
        // Asked for after this layout pass, which would ignore it.
        page.post { page.requestLayout() }
    }

    private companion object {
        const val MATCH = ViewGroup.LayoutParams.MATCH_PARENT
    }
}
