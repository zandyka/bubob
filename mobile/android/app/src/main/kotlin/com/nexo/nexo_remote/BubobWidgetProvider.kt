package com.nexo.nexo_remote

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.text.format.DateFormat
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.util.Date

/**
 * Bubob home-screen widget (2x2, resizable to 4x2).
 *
 * The Flutter app sends a small JSON summary through the `bubob/audio` MethodChannel
 * ("updateHomeWidget"); it is stored in SharedPreferences and drawn here. The widget
 * never polls and never touches the network (updatePeriodMillis is 0): it only redraws
 * when the app pushes a new summary. Its buttons open the app with an intent extra
 * (`bubob_action` = "lock" / "keep_awake") and the app performs the action.
 */
class BubobWidgetProvider : AppWidgetProvider() {

    companion object {
        const val EXTRA_ACTION = "bubob_action"
        const val ACTION_LOCK = "lock"
        const val ACTION_KEEP_AWAKE = "keep_awake"

        private const val PREFS = "bubob_home_widget"
        private const val KEY_SUMMARY = "summary"
        private const val DEFAULT_ACCENT = 0xFFF97316L
        private const val TEXT_PRIMARY = 0xFFF4F4F5L

        /** Stores the latest summary from Flutter and redraws every placed widget. */
        fun saveAndRefresh(context: Context, json: String) {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit()
                .putString(KEY_SUMMARY, json)
                .apply()
            refreshAll(context)
        }

        /**
         * The app's connection ends with its Flutter engine, so when the activity is
         * destroyed the widget should stop claiming the PC is online.
         */
        fun markOffline(context: Context) {
            val s = readSummary(context) ?: return
            if (!s.optBoolean("connected", false)) return
            try {
                s.put("connected", false)
                saveAndRefresh(context, s.toString())
            } catch (_: Exception) {
            }
        }

        private fun refreshAll(context: Context) {
            val manager = AppWidgetManager.getInstance(context) ?: return
            val ids = manager.getAppWidgetIds(ComponentName(context, BubobWidgetProvider::class.java))
            for (id in ids) {
                manager.updateAppWidget(id, buildViews(context))
            }
        }

        private fun readSummary(context: Context): JSONObject? {
            val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_SUMMARY, null)
                ?: return null
            return try {
                JSONObject(raw)
            } catch (_: Exception) {
                null
            }
        }

        private fun launchIntent(context: Context, action: String?, requestCode: Int): PendingIntent {
            val intent = Intent(context, MainActivity::class.java).apply {
                // A distinct action per button keeps the PendingIntents apart (extras don't).
                this.action = if (action == null) Intent.ACTION_MAIN else "com.nexo.nexo_remote.WIDGET_$action"
                if (action != null) putExtra(EXTRA_ACTION, action)
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            }
            var piFlags = PendingIntent.FLAG_UPDATE_CURRENT
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                piFlags = piFlags or PendingIntent.FLAG_IMMUTABLE
            }
            return PendingIntent.getActivity(context, requestCode, intent, piFlags)
        }

        fun buildViews(context: Context): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.bubob_widget)
            val s = readSummary(context)

            val pcName = s?.optString("pcName", "")?.takeIf { it.isNotBlank() }
                ?: context.getString(R.string.bubob_widget_name)
            val connected = s?.optBoolean("connected", false) ?: false
            val coding = s?.optString("coding", "")?.takeIf { it.isNotBlank() } ?: "--"
            val codingNow = s?.optBoolean("codingNow", false) ?: false
            val quota = s?.optInt("quota", -1) ?: -1
            val next = s?.optString("next", "") ?: ""
            val accent = (s?.optLong("accent", DEFAULT_ACCENT) ?: DEFAULT_ACCENT).toInt()
            val updatedAt = s?.optLong("updatedAt", 0L) ?: 0L

            views.setTextViewText(R.id.widget_pc_name, pcName)
            views.setImageViewResource(
                R.id.widget_dot,
                if (connected) R.drawable.bubob_widget_dot_on else R.drawable.bubob_widget_dot_off
            )

            // A widget doesn't tick, so the status says when it was last true.
            val status = if (s == null) {
                context.getString(R.string.bubob_widget_setup)
            } else {
                val at = if (updatedAt > 0L) DateFormat.getTimeFormat(context).format(Date(updatedAt)) else "--"
                context.getString(
                    if (connected) R.string.bubob_widget_online else R.string.bubob_widget_offline,
                    at
                )
            }
            views.setTextViewText(R.id.widget_status, status)

            views.setTextViewText(R.id.widget_coding, coding)
            views.setTextColor(R.id.widget_coding, if (codingNow) accent else TEXT_PRIMARY.toInt())

            if (quota in 0..100) {
                views.setTextViewText(R.id.widget_quota, context.getString(R.string.bubob_widget_quota, quota))
                views.setViewVisibility(R.id.widget_quota, View.VISIBLE)
            } else {
                views.setTextViewText(R.id.widget_quota, "")
                views.setViewVisibility(R.id.widget_quota, View.GONE)
            }
            views.setTextViewText(R.id.widget_next, next)

            views.setOnClickPendingIntent(R.id.widget_root, launchIntent(context, null, 0))
            views.setOnClickPendingIntent(R.id.widget_lock, launchIntent(context, ACTION_LOCK, 1))
            views.setOnClickPendingIntent(R.id.widget_awake, launchIntent(context, ACTION_KEEP_AWAKE, 2))
            return views
        }
    }

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        for (id in appWidgetIds) {
            appWidgetManager.updateAppWidget(id, buildViews(context))
        }
    }
}
