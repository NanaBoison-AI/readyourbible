package app.readyourbible;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Iterator;
import org.json.JSONException;
import org.json.JSONObject;

/** What the widget shows, worked out the same way as facts() in src/app.js. No Android in here, so it can be tested anywhere. */
final class Reading {
    static final int ALL = 1189;
    private static final String[] NAMES = "Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Joshua|Judges|Ruth|1 Samuel|2 Samuel|1 Kings|2 Kings|1 Chronicles|2 Chronicles|Ezra|Nehemiah|Esther|Job|Psalms|Proverbs|Ecclesiastes|Song of Solomon|Isaiah|Jeremiah|Lamentations|Ezekiel|Daniel|Hosea|Joel|Amos|Obadiah|Jonah|Micah|Nahum|Habakkuk|Zephaniah|Haggai|Zechariah|Malachi|Matthew|Mark|Luke|John|Acts|Romans|1 Corinthians|2 Corinthians|Galatians|Ephesians|Philippians|Colossians|1 Thessalonians|2 Thessalonians|1 Timothy|2 Timothy|Titus|Philemon|Hebrews|James|1 Peter|2 Peter|1 John|2 John|3 John|Jude|Revelation".split("\\|");
    private static final int[] SIZES = {50,40,27,36,34,24,21,4,31,24,22,25,29,36,10,13,10,42,150,31,12,8,66,52,5,48,12,14,3,9,1,4,7,3,3,3,2,14,4,28,16,24,21,28,16,16,13,6,6,4,4,5,3,6,4,3,1,13,5,5,3,5,1,1,1,22};

    final String title, today, total, path;
    final int percent;

    private Reading(String title, String today, String total, String path, int percent) { this.title = title; this.today = today; this.total = total; this.path = path; this.percent = percent; }

    /** From the answer of /w/<key>. "next" is null when the whole Bible is read. */
    static Reading of(JSONObject w, LocalDate day) throws JSONException {
        int n = w.getInt("chapters"), books = w.getInt("books"), next = w.isNull("next") ? -1 : w.getInt("next"), t = w.getJSONObject("log").optInt(day.toString(), 0), length = Math.max(1, w.optInt("length", 1));
        String month = w.getString("month");
        LocalDate first = YearMonth.parse(month).atDay(1);
        long days = first.plusMonths(length).toEpochDay() - first.toEpochDay(), at = day.toEpochDay() - first.toEpochDay() + 1;
        int goal = (int) Math.ceil((ALL - Math.max(0, n - t)) / (double) (at < 1 ? days : Math.max(1, days - at + 1)));
        boolean done = n >= ALL || next < 0;
        String today = done ? "You have read the whole Bible" : at < 1 ? "Your plan starts " + (at == 0 ? "tomorrow" : "in " + (1 - at) + " days") : at > days ? count(ALL - n, "chapter") + " left. Your plan is over" : t + " of " + goal + " chapters today";
        int percent = done ? 100 : at < 1 ? 0 : at > days ? n * 100 / ALL : Math.min(100, t * 100 / Math.max(1, goal));
        return new Reading(done ? "Finished" : refOf(next), today, String.format(java.util.Locale.ENGLISH, "%,d of %,d chapters, %s", n, ALL, count(books, "book")), done ? "/#/" : pathOf(next), percent);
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
    private static String count(int n, String one) { return String.format(java.util.Locale.ENGLISH, "%,d %s%s", n, one, n == 1 ? "" : "s"); }
}
