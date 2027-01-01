package app.readyourbible;

import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import org.json.JSONException;
import org.json.JSONObject;

/** What the widget shows, worked out the same way as facts() in src/app.js. No Android in here, so it can be tested anywhere. */
final class Reading {
    static final int ALL = 1189;
    private static final String[] NAMES = "Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Joshua|Judges|Ruth|1 Samuel|2 Samuel|1 Kings|2 Kings|1 Chronicles|2 Chronicles|Ezra|Nehemiah|Esther|Job|Psalms|Proverbs|Ecclesiastes|Song of Solomon|Isaiah|Jeremiah|Lamentations|Ezekiel|Daniel|Hosea|Joel|Amos|Obadiah|Jonah|Micah|Nahum|Habakkuk|Zephaniah|Haggai|Zechariah|Malachi|Matthew|Mark|Luke|John|Acts|Romans|1 Corinthians|2 Corinthians|Galatians|Ephesians|Philippians|Colossians|1 Thessalonians|2 Thessalonians|1 Timothy|2 Timothy|Titus|Philemon|Hebrews|James|1 Peter|2 Peter|1 John|2 John|3 John|Jude|Revelation".split("\\|");
    private static final int[] SIZES = {50,40,27,36,34,24,21,4,31,24,22,25,29,36,10,13,10,42,150,31,12,8,66,52,5,48,12,14,3,9,1,4,7,3,3,3,2,14,4,28,16,24,21,28,16,16,13,6,6,4,4,5,3,6,4,3,1,13,5,5,3,5,1,1,1,22};

    final int n, books, goal;
    final boolean done, soon; // soon: the plan starts later
    /** title is the plan, such as "January, day 1 of 31". brief and tiny are the same for less room. ref is the next chapter, or null when all is read. */
    final String title, brief, tiny, pace, ref, path;
    private final LocalDate first;
    private final int length;
    private final long days, at;

    /** From the answer of /w/<key>, which is this many hours old. "next" is null when the whole Bible is read. */
    Reading(JSONObject w, LocalDate day, long hours) throws JSONException {
        int next = w.isNull("next") ? -1 : w.getInt("next"), t = w.getJSONObject("log").optInt(day.toString(), 0);
        n = w.getInt("chapters"); books = w.getInt("books"); length = Math.max(1, w.optInt("length", 1));
        first = YearMonth.parse(w.getString("month")).atDay(1);
        days = first.plusMonths(length).toEpochDay() - first.toEpochDay(); at = day.toEpochDay() - first.toEpochDay() + 1;
        goal = (int) Math.ceil((ALL - Math.max(0, n - t)) / (double) (at < 1 ? days : Math.max(1, days - at + 1)));
        done = n >= ALL || next < 0; soon = at < 1;
        boolean over = at > days, one = length == 1;
        String name = first.getMonth().getDisplayName(TextStyle.FULL, Locale.ENGLISH);
        title = done ? "All read" : soon ? "Starts " + (at == 0 ? "tomorrow" : date(first)) : over ? (one ? name : "Plan") + " is over" : one ? name + ", day " + at + " of " + days : "Day " + at + " of " + days;
        brief = done ? "All read" : soon || one ? name : over ? "Plan is over" : "Day " + at;
        tiny = !one && !soon && !over && !done ? "Day " + at : name.substring(0, 3);
        pace = hours >= 3 ? (hours < 48 ? hours + " h" : hours / 24 + " days") + " old" : done ? count(ALL, "chapter") : soon ? goal + " a day" : over ? "Next to read" : t + " of " + goal + " today";
        ref = done ? null : refOf(next); path = done ? "/#/" : pathOf(next);
    }

    /** Never 0% once something is read, and never 100% before all is. */
    static int percent(int part, int whole) { return part <= 0 ? 0 : part >= whole ? 100 : Math.min(99, Math.max(1, Math.round(part * 100f / whole))); }

    /** How many chapters should be read by the end of each week, or of each month in a longer plan: at most k rows, from now on. Each is the date, the chapters, and how many are still to go. */
    String[][] plan(int k) {
        List<Integer> ends = new ArrayList<>();
        if (length == 1) { for (int d = 7; d <= 28; d += 7) ends.add(d); if (days > 28) ends.add((int) days); }
        else for (int i = 1; i <= length; i++) ends.add((int) (first.plusMonths(i).toEpochDay() - first.toEpochDay()));
        int from = 0;
        while (from < ends.size() - k && ends.get(from) < at) from++;
        String[][] rows = new String[Math.min(k, ends.size() - from)][];
        for (int i = 0; i < rows.length; i++) {
            int d = ends.get(from + i), due = (int) Math.ceil(ALL * (double) d / days);
            rows[i] = new String[] { date(first.plusDays(d - 1)), count(due, "chapter"), n >= due ? "Reached" : due - n + " to go" };
        }
        return rows;
    }

    /** From what the web app keeps on the phone as "me", so that the widget changes at once, even with no connection. The same shape as /w/<key>. */
    static JSONObject fromApp(JSONObject me) throws JSONException {
        String bits = me.getString("bits");
        if (bits.length() != ALL) throw new JSONException("bits");
        int n = 0, books = 0, from = 0;
        for (int size : SIZES) { int r = 0; for (int i = from; i < from + size; i++) if (bits.charAt(i) == '1') r++; n += r; if (r == size) books++; from += size; }
        int next = bits.indexOf('0', Math.max(0, me.optInt("last", -1)));
        if (next < 0) next = bits.indexOf('0');
        JSONObject log = new JSONObject(), all = me.getJSONObject("log");
        for (Iterator<String> k = all.keys(); k.hasNext(); ) { String d = k.next(); log.put(d, all.getInt(d)); }
        return new JSONObject().put("month", me.getString("month")).put("length", me.optInt("length", 1)).put("chapters", n).put("books", books).put("next", next < 0 ? JSONObject.NULL : next).put("log", log);
    }

    static String refOf(int i) { int b = bookOf(i); return (b == 18 ? "Psalm" : NAMES[b]) + " " + (i - fromOf(b) + 1); }
    static String pathOf(int i) { int b = bookOf(i); return "/#/read/" + b + "/" + (i - fromOf(b) + 1); }
    private static int bookOf(int i) { int b = 0; while (i >= SIZES[b]) i -= SIZES[b++]; return b; }
    private static int fromOf(int b) { int s = 0; for (int k = 0; k < b; k++) s += SIZES[k]; return s; }
    private static String date(LocalDate d) { return d.getMonth().getDisplayName(TextStyle.SHORT, Locale.ENGLISH) + " " + d.getDayOfMonth(); }
    static String count(int n, String one) { return n + " " + one + (n == 1 ? "" : "s"); }
}
