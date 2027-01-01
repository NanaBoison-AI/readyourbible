package app.readyourbible;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import java.time.LocalDate;
import org.json.JSONException;
import org.json.JSONObject;

/** The Home screen widget. It draws what Store has. Refresh and MainActivity bring new counts. */
public final class Widget extends AppWidgetProvider {
    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { draw(c, m, ids); Refresh.now(c); Refresh.often(c); } // about every 30 minutes, which also starts a new day
    @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle size) { draw(c, m, id); }
    @Override public void onDisabled(Context c) { Refresh.stop(c); }

    static void drawAll(Context c) { AppWidgetManager m = AppWidgetManager.getInstance(c); draw(c, m, ids(c, m)); }
    static boolean any(Context c) { return ids(c, AppWidgetManager.getInstance(c)).length > 0; }
    private static int[] ids(Context c, AppWidgetManager m) { return m.getAppWidgetIds(new ComponentName(c, Widget.class)); }

    private static void draw(Context c, AppWidgetManager m, int... ids) { for (int id : ids) m.updateAppWidget(id, view(c, m.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250) < 220)); }

    static RemoteViews view(Context c, boolean small) {
        RemoteViews v = new RemoteViews(c.getPackageName(), small ? R.layout.widget_small : R.layout.widget_wide);
        Reading r = null;
        try { String s = new Store(c).counts(); if (!s.isEmpty()) r = Reading.of(new JSONObject(s), LocalDate.now()); } catch (JSONException | RuntimeException e) { /* shown as signed out until the next counts */ }
        v.setTextViewText(R.id.title, r == null ? "Read Your Bible" : r.title);
        v.setTextViewText(R.id.today, r == null ? "Open the app to start" : r.today);
        v.setTextViewText(R.id.read, r == null || r.path.equals("/#/") ? "Open" : "Read");
        if (!small) {
            v.setViewVisibility(R.id.label, r == null || r.path.equals("/#/") ? View.GONE : View.VISIBLE);
            v.setViewVisibility(R.id.bar, r == null ? View.GONE : View.VISIBLE);
            v.setViewVisibility(R.id.total, r == null ? View.GONE : View.VISIBLE);
            if (r != null) { v.setProgressBar(R.id.bar, 100, r.percent, false); v.setTextViewText(R.id.total, r.total); }
        }
        v.setOnClickPendingIntent(android.R.id.background, open(c, 0, "/#/"));
        v.setOnClickPendingIntent(R.id.read, open(c, 1, r == null ? "/#/" : r.path));
        return v;
    }

    private static PendingIntent open(Context c, int which, String path) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(c.getString(R.string.site) + path), c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, which, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
