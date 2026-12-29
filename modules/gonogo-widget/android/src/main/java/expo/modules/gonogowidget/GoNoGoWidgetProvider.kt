package expo.modules.gonogowidget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.widget.RemoteViews

/**
 * 2x2 home screen widget mirroring the in-app Go/No-Go card and the iOS widget:
 * status icon + label on the status-tinted card background, or a lock for free users.
 * Tapping the widget opens the app.
 */
class GoNoGoWidgetProvider : AppWidgetProvider() {

  override fun onUpdate(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetIds: IntArray,
  ) {
    appWidgetIds.forEach { updateWidget(context, appWidgetManager, it) }
  }

  companion object {
    const val PREFS_NAME = "gonogo_widget"
    const val KEY_STATUS = "status"
    const val KEY_LABEL = "label"
    const val KEY_IS_PRO = "isPro"
    const val KEY_UPDATED_AT = "updatedAt"

    /** A status older than this says nothing about the weather now. The widget then asks to open the app. */
    private const val MAX_AGE_MS = 3 * 60 * 60 * 1000L

    // Same palette as the in-app card (tailwind.config.js).
    private const val COLOR_GREEN = 0xFF22C55E.toInt()
    private const val COLOR_YELLOW = 0xFFEAB308.toInt()
    private const val COLOR_RED = 0xFFEF4444.toInt()
    private const val COLOR_NEUTRAL = 0xFF94A3B8.toInt()

    /** Refresh every placed widget instance with the latest stored status. */
    fun requestUpdate(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(
        ComponentName(context, GoNoGoWidgetProvider::class.java),
      )
      ids.forEach { updateWidget(context, manager, it) }
    }

    private fun updateWidget(
      context: Context,
      manager: AppWidgetManager,
      widgetId: Int,
    ) {
      val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      val isCurrent = System.currentTimeMillis() - prefs.getLong(KEY_UPDATED_AT, 0) < MAX_AGE_MS
      val status = if (isCurrent) prefs.getString(KEY_STATUS, null) else null
      val label = if (isCurrent) prefs.getString(KEY_LABEL, null) else null
      val isPro = prefs.getBoolean(KEY_IS_PRO, false)

      // The widget is a Pro feature; free users see a locked placeholder.
      val views = if (isPro) statusViews(context, status, label) else lockedViews(context)

      // Tap anywhere on the widget opens the app.
      context.packageManager.getLaunchIntentForPackage(context.packageName)?.let { launch ->
        val pendingIntent = PendingIntent.getActivity(
          context,
          0,
          launch,
          PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        views.setOnClickPendingIntent(R.id.widget_root, pendingIntent)
      }

      manager.updateAppWidget(widgetId, views)
    }

    /** Texts are set here: in the layout they would follow the phone's language, not the app's. */
    private fun lockedViews(context: Context): RemoteViews =
      RemoteViews(context.packageName, R.layout.widget_go_nogo_locked).apply {
        setTextViewText(R.id.widget_locked_title, context.getString(R.string.gonogo_widget_pro_feature))
        setTextViewText(R.id.widget_locked_hint, context.getString(R.string.gonogo_widget_upgrade))
      }

    private fun statusViews(context: Context, status: String?, label: String?): RemoteViews {
      val (background, icon, color, fallbackLabelRes) = when (status) {
        "green" -> WidgetStyle(R.drawable.widget_bg_green, R.drawable.ic_widget_check, COLOR_GREEN, R.string.gonogo_widget_go)
        "yellow" -> WidgetStyle(R.drawable.widget_bg_yellow, R.drawable.ic_widget_warning, COLOR_YELLOW, R.string.gonogo_widget_caution)
        "red" -> WidgetStyle(R.drawable.widget_bg_red, R.drawable.ic_widget_close, COLOR_RED, R.string.gonogo_widget_no_go)
        else -> WidgetStyle(R.drawable.widget_bg_neutral, R.drawable.ic_widget_drone, COLOR_NEUTRAL, R.string.gonogo_widget_open_app)
      }

      return RemoteViews(context.packageName, R.layout.widget_go_nogo).apply {
        setInt(R.id.widget_root, "setBackgroundResource", background)
        setImageViewResource(R.id.widget_icon, icon)
        setInt(R.id.widget_icon, "setColorFilter", color)
        setTextViewText(R.id.widget_label, label?.takeIf { it.isNotEmpty() } ?: context.getString(fallbackLabelRes))
        setTextColor(R.id.widget_label, color)
      }
    }
  }

  private data class WidgetStyle(
    val background: Int,
    val icon: Int,
    val color: Int,
    val fallbackLabelRes: Int,
  )
}
