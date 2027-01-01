package app.readyourbible;

import android.content.Context;
import android.content.SharedPreferences;

/** What the widget knows: the reader's widget key, which can only read counts, and the last counts. Never the sign-in code. */
final class Store {
    private final SharedPreferences p;
    Store(Context c) { p = c.getSharedPreferences("widget", Context.MODE_PRIVATE); }
    String key() { return p.getString("key", ""); }
    String counts() { return p.getString("counts", ""); }
    /** True when something changed. */
    boolean save(String key, String counts) {
        if (key.equals(key()) && counts.equals(counts())) return false;
        p.edit().putString("key", key).putString("counts", counts).apply();
        return true;
    }
    boolean offered() { return p.getBoolean("offered", false); }
    void setOffered() { p.edit().putBoolean("offered", true).apply(); }
}
