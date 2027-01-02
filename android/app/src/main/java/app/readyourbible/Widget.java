package app.readyourbible;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.SizeF;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Map;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The Home screen widget: chapters on a yellow band and books on a grey one, read and left, by count and percent.
 * The phone lists it in four sizes. They are all this one, and each takes the design of the size it has, also after resizing.
 * It draws what Store has. Refresh and MainActivity bring new counts. All sizes are in dp.
 */
public class Widget extends AppWidgetProvider {
    // The names of these classes can't change: a widget on a Home screen belongs to its class. Widget itself is the wide one
    public static final class Small extends Widget {}
    public static final class Tall extends Widget {}
    public static final class Large extends Widget {}
    private static final Class<?>[] SIZES = { Widget.class, Small.class, Tall.class, Large.class };

    private static final String REFRESH = "app.readyourbible.REFRESH";

    @Override public void onReceive(Context c, Intent i) { if (REFRESH.equals(i.getAction())) { drawAll(c); Refresh.now(c); } else super.onReceive(c, i); }
    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { draw(c, m, ids); Refresh.now(c); Refresh.often(c); } // about every 30 minutes, which also starts a new day
    @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle size) { draw(c, m, id); }
    @Override public void onDisabled(Context c) { if (!any(c)) Refresh.stop(c); } // the last one of this size. Others may still be there

    static void drawAll(Context c) { AppWidgetManager m = AppWidgetManager.getInstance(c); draw(c, m, ids(c, m)); }
    static boolean any(Context c) { return ids(c, AppWidgetManager.getInstance(c)).length > 0; }
    private static int[] ids(Context c, AppWidgetManager m) { return Arrays.stream(SIZES).flatMapToInt(s -> Arrays.stream(m.getAppWidgetIds(new ComponentName(c, s)))).toArray(); }

    private static void draw(Context c, AppWidgetManager m, int... ids) {
        Store store = new Store(c);
        Reading r = null;
        try { if (!store.counts().isEmpty()) r = new Reading(new JSONObject(store.counts()), LocalDate.now(), store.hours()); } catch (JSONException | RuntimeException e) { /* shown as signed out until the next counts */ }
        for (int id : ids) m.updateAppWidget(id, forSizes(c, r, m.getAppWidgetOptions(id)));
    }

    /** One picture for each size that the Home screen can give it, such as upright and on its side. */
    private static RemoteViews forSizes(Context c, Reading r, Bundle o) {
        if (Build.VERSION.SDK_INT >= 31) {
            ArrayList<SizeF> sizes = o.getParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES);
            if (sizes != null && !sizes.isEmpty()) {
                Map<SizeF, RemoteViews> all = new LinkedHashMap<>();
                for (SizeF s : sizes) if (all.size() < 8) all.put(s, view(c, r, s.getWidth(), s.getHeight()));
                return new RemoteViews(all);
            }
        }
        float w = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH), h = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT), w2 = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH), h2 = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT);
        return w <= 0 || h <= 0 || w2 <= 0 || h2 <= 0 ? view(c, r, 340, 190) : new RemoteViews(view(c, r, w2, h2), view(c, r, w, h));
    }

    static RemoteViews view(Context c, Reading r, float w, float h) {
        boolean wide = w >= 250, high = h >= 280;
        RemoteViews v = r == null ? empty(c, w, h) : wide && h < 160 ? flat(c, r) : wide || high ? full(c, r, w, h, wide, high) : small(c, r, w, h);
        v.setOnClickPendingIntent(android.R.id.background, open(c, 0, "/#/"));
        v.setOnClickPendingIntent(R.id.read, open(c, 1, r == null ? "/#/" : r.path));
        if (r != null) v.setOnClickPendingIntent(wide || !high ? R.id.refresh : R.id.head_refresh, refresh(c));
        if (r != null && high) v.setOnClickPendingIntent(R.id.head_refresh, refresh(c));
        return v;
    }

    /** Signed out, or no counts yet. */
    private static RemoteViews empty(Context c, float w, float h) {
        RemoteViews v = views(c, R.layout.widget_empty);
        float s = scale(c, w, h);
        size(v, s, 15, R.id.name, R.id.read_text);
        if (h < 130) v.setViewVisibility(R.id.name, View.GONE);
        size(v, s, w < 150 || h < 160 ? 17 : w < 230 ? 20 : 28, R.id.value);
        v.setTextViewText(R.id.read_text, w < 150 ? "Open" : "Open app");
        show(v, R.id.picture, h >= 280);
        return v;
    }

    private static RemoteViews small(Context c, Reading r, float w, float h) {
        RemoteViews v = views(c, R.layout.widget_small);
        float s = scale(c, w, h);
        size(v, s, 13, R.id.note, R.id.books); size(v, s, 15, R.id.read_text);
        int e = edge(w, h), left = Reading.ALL - r.n, p = Reading.percent(r.n, Reading.ALL);
        boolean books = h >= 190;
        float room = (h - 60 - (books ? 28 : 0) - e) / s;
        pad(c, v, R.id.band, e, room > 76 ? e : 8); pad(c, v, R.id.books, e, 12); pad(c, v, R.id.foot, e, 0);
        v.setTextViewText(R.id.name, r.done ? "Chapters read" : "Chapters left"); size(v, s, w < 160 ? 13 : 15, R.id.name);
        v.setTextViewText(R.id.value, "" + (r.done ? Reading.ALL : left)); size(v, s, room > 102 ? 34 : 28, R.id.value);
        show(v, R.id.bar, room > 90); bar(c, v, w - 2 * e, r.n, Reading.ALL, R.color.black, R.color.track_on_sun);
        v.setTextViewText(R.id.note, w - 2 * e > 125 && !r.done ? r.n + " read, " + p + "%" : p + "% read");
        show(v, R.id.note, h - 60 - (books ? 28 : 0) - (room > 76 ? e : 8) >= (room > 102 ? 82 : 75) * s); // not half of it
        show(v, R.id.books, books);
        v.setTextViewText(R.id.books, r.done ? "66 books read" : w - 2 * e > 150 ? Reading.count(r.books, "book") + " read, " + (66 - r.books) + " left" : Reading.count(66 - r.books, "book") + " left");
        v.setTextViewText(R.id.read_text, r.done ? "Open" : h < 160 || w - 2 * e - 48 < 80 * s ? "Read" : "Read next");
        return v;
    }

    /** Wide, and only one row high. */
    private static RemoteViews flat(Context c, Reading r) {
        RemoteViews v = views(c, R.layout.widget_flat);
        size(v, 1, 13, R.id.chapters_name, R.id.chapters_note, R.id.books_name, R.id.books_note); size(v, 1, 28, R.id.chapters_left, R.id.books_left); size(v, 1, 15, R.id.read_text);
        v.setTextViewText(R.id.chapters_left, "" + (Reading.ALL - r.n)); v.setTextViewText(R.id.chapters_note, 100 - Reading.percent(r.n, Reading.ALL) + "% left");
        v.setTextViewText(R.id.books_left, "" + (66 - r.books)); v.setTextViewText(R.id.books_note, 100 - Reading.percent(r.books, 66) + "% left");
        v.setTextViewText(R.id.read_text, r.done ? "Open" : "Read");
        return v;
    }

    /** Wide, tall or large (both). */
    private static RemoteViews full(Context c, Reading r, float w, float h, boolean wide, boolean high) {
        RemoteViews v = views(c, R.layout.widget_full);
        float s = scale(c, w, h);
        size(v, s, 15, R.id.head_text, R.id.head_pace, R.id.read_text); size(v, s, 13, R.id.next_pace);
        boolean large = wide && high, head = high || h >= 240, next = high && h >= 340, plan = large && h >= 460;
        int e = edge(w, h);
        float free = h - (head ? 56 : 0) - 60 - (next ? 64 : 0);
        String[][] rows = plan ? r.plan(Math.max(1, (int) ((Math.min(168, free * .42f) - 26) / 26))) : new String[0][];
        float band = (free - (plan ? 26 + 26 * rows.length : 0)) / 2;

        show(v, R.id.head, head); pad(c, v, R.id.head, e, 8);
        v.setTextViewText(R.id.head_text, wide ? r.title : w < 150 ? r.tiny : r.brief);
        show(v, R.id.head_pace, wide && !high && w >= 380 && !r.done); v.setTextViewText(R.id.head_pace, r.pace);
        show(v, R.id.head_refresh, high); show(v, R.id.refresh, !high);

        v.removeAllViews(R.id.bands);
        String note = wide && !head && w >= 340 && band >= 66 ? r.pace : null;
        v.addView(R.id.bands, band(c, s, true, r.n, Reading.ALL, e, w, band, wide, null, !head));
        v.addView(R.id.bands, band(c, s, false, r.books, 66, e, w, band, wide, note, false));

        show(v, R.id.next, next); pad(c, v, R.id.next, e, 0);
        show(v, R.id.next_icon, w >= 170); v.setImageViewResource(R.id.next_icon, r.done ? R.drawable.widget_check : R.drawable.widget_book);
        v.setTextViewText(R.id.next_ref, r.done ? "All 66 books" : r.ref); size(v, s, w < 170 ? 13 : 15, R.id.next_ref);
        v.setTextViewText(R.id.next_pace, large && r.soon && !r.done ? r.pace.replace(" a day", " chapters a day") : r.pace);

        show(v, R.id.plan, plan); pad(c, v, R.id.plan, e, 0);
        v.removeAllViews(R.id.plan);
        if (plan) {
            RemoteViews t = views(c, R.layout.plan_row);
            size(t, s, 13, R.id.date, R.id.due, R.id.state);
            t.setViewVisibility(R.id.date, View.GONE); t.setTextViewText(R.id.due, "To finish on time");
            v.addView(R.id.plan, t);
        }
        for (String[] row : rows) {
            RemoteViews t = views(c, R.layout.plan_row);
            size(t, s, 13, R.id.date, R.id.due, R.id.state);
            t.setTextViewText(R.id.date, row[0]); t.setTextViewText(R.id.due, row[1]); t.setTextViewText(R.id.state, row[2]);
            if (row[2].equals("Reached")) t.setTextColor(R.id.state, c.getColor(R.color.sun));
            v.addView(R.id.plan, t);
        }
        pad(c, v, R.id.foot, e, 0);
        v.setTextViewText(R.id.read_text, r.done ? "Open" : wide ? (w < 300 * s ? "Read next" : "Read " + r.ref) : w < 150 ? "Read" : "Read next");
        return v;
    }

    /** What is read and what is left, in one of three forms: side by side with the bar, one large number, or two smaller ones. */
    private static RemoteViews band(Context c, float s, boolean chapters, int part, int whole, int e, float w, float h, boolean side, String note, boolean top) {
        int p = Reading.percent(part, whole), ink = c.getColor(chapters ? R.color.black : R.color.white), soft = c.getColor(chapters ? R.color.black : R.color.soft_on_band);
        float inner = h - 12;
        boolean stack = !side && w - 2 * e >= 125 && inner >= 100 * s, narrow = w < 170;
        RemoteViews v = views(c, side ? R.layout.band_side : stack ? R.layout.band_stack : R.layout.band_cells);
        v.setInt(R.id.band, "setBackgroundResource", top ? R.drawable.widget_top : chapters ? R.color.sun : R.color.band);
        pad(c, v, R.id.band, e, 0);
        size(v, s, 15, R.id.name); size(v, s, 13, R.id.left_note, R.id.read_note);
        v.setTextViewText(R.id.name, chapters ? "Chapters" : "Books"); v.setTextColor(R.id.name, ink);
        v.setTextViewText(R.id.left, "" + (whole - part)); v.setTextColor(R.id.left, ink);
        v.setTextColor(R.id.left_note, soft); v.setTextColor(R.id.read_note, soft);
        bar(c, v, side ? (w - 2 * e - 24) * .38f : w - 2 * e, part, whole, chapters ? R.color.black : R.color.sun, chapters ? R.color.track_on_sun : R.color.track_on_band);
        if (stack) {
            size(v, s, inner >= 112 * s ? 34 : 28, R.id.left);
            v.setTextViewText(R.id.left_note, 100 - p + "% left"); v.setTextViewText(R.id.read_note, part + " read, " + p + "%");
            return v;
        }
        boolean words = !side && narrow;
        float rest = inner - (17 + 16 + (narrow ? 16 : 0)) * s;
        boolean withBar = side || rest >= 40 * s;
        float number = side ? number(s, (w - 2 * e - 24) * .31f, h < 66 ? h - 8 - 16 * s : inner - 17 * s) : number(s, (w - 2 * e - 8) / 2, rest - (withBar ? 16 : 0));
        show(v, R.id.bar, withBar);
        v.setTextViewText(R.id.read, "" + part); v.setTextColor(R.id.read, ink); size(v, s, number, R.id.read); size(v, s, number, R.id.left);
        v.setTextViewText(R.id.read_note, p + (words ? "%" : "% read")); v.setTextViewText(R.id.left_note, 100 - p + (words ? "%" : "% left"));
        if (side) { size(v, s, 13, R.id.note); show(v, R.id.note, note != null); if (note != null) { v.setTextViewText(R.id.note, note); v.setTextColor(R.id.note, soft); } }
        else {
            size(v, s, narrow ? 13 : 15, R.id.name);
            for (int id : new int[] { R.id.read_word, R.id.left_word }) { size(v, s, 13, id); show(v, id, words); v.setTextColor(id, soft); }
        }
        return v;
    }

    private static float number(float s, float room, float high) { for (int n : new int[] { 34, 28, 20 }) if (n * 2.5f * s <= room && n * 1.25f * s <= high) return n; return 17; }
    /** The person's own text size, but never so large that words are cut off. */
    private static float scale(Context c, float w, float h) {
        float most = w < 150 || h < 160 ? 1 : w >= 250 ? w / 230 : h >= 280 && h < 340 ? Math.min(1.1f, w / 150) : w / 137;
        return Math.max(1, Math.min(Math.min(1.3f, most), c.getResources().getConfiguration().fontScale));
    }
    private static int edge(float w, float h) { return w < 150 || h < 130 ? 16 : 20; }
    private static RemoteViews views(Context c, int layout) { return new RemoteViews(c.getPackageName(), layout); }
    private static void show(RemoteViews v, int id, boolean on) { v.setViewVisibility(id, on ? View.VISIBLE : View.GONE); }
    private static void size(RemoteViews v, float s, float size, int... ids) { for (int id : ids) v.setTextViewTextSize(id, TypedValue.COMPLEX_UNIT_DIP, size * s); } // s is from scale()
    private static void pad(Context c, RemoteViews v, int id, int side, int top) { float d = c.getResources().getDisplayMetrics().density; v.setViewPadding(id, Math.round(side * d), Math.round(top * d), Math.round(side * d), id == R.id.foot ? Math.round(4 * d) : 0); }

    /** What is read, a gap, the rest, and a dot at the end. */
    private static void bar(Context c, RemoteViews v, float width, int part, int whole, int fill, int track) {
        float d = c.getResources().getDisplayMetrics().density, h = 8 * d, w = Math.max(40, width) * d, x = Math.max(h, w * part / whole);
        Bitmap b = Bitmap.createBitmap(Math.round(w), Math.round(h), Bitmap.Config.ARGB_8888);
        Canvas on = new Canvas(b);
        Paint ink = new Paint(Paint.ANTI_ALIAS_FLAG), rest = new Paint(Paint.ANTI_ALIAS_FLAG);
        ink.setColor(c.getColor(fill)); rest.setColor(c.getColor(track));
        if (w - x - 4 * d >= h) { on.drawRoundRect(x + 4 * d, 0, w, h, h / 2, h / 2, rest); on.drawCircle(w - h / 2, h / 2, 2 * d, ink); }
        on.drawRoundRect(0, 0, part >= whole ? w : x, h, h / 2, h / 2, ink);
        v.setImageViewBitmap(R.id.bar, b);
    }

    private static PendingIntent open(Context c, int which, String path) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(c.getString(R.string.site) + path), c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, which, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    private static PendingIntent refresh(Context c) { return PendingIntent.getBroadcast(c, 2, new Intent(REFRESH, null, c, Widget.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE); }
}
