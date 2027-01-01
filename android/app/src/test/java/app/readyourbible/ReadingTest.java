package app.readyourbible;

import static org.junit.Assert.assertEquals;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.time.LocalDate;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

public class ReadingTest {
    /** facts.json is made by facts.mjs, which runs the real src/app.js, so the widget and the app can't drift apart unnoticed. */
    @Test public void sameAsTheWebApp() throws Exception {
        JSONArray cases = new JSONArray(new String(Files.readAllBytes(Paths.get("src/test/facts.json")), "UTF-8"));
        for (int i = 0; i < cases.length(); i++) {
            JSONObject c = cases.getJSONObject(i), w = Reading.fromApp(c.getJSONObject("me"));
            Reading r = new Reading(w, LocalDate.parse(c.getString("day")), 0);
            String at = "case " + i + " " + c.getString("day");
            assertEquals(at, c.getInt("n"), w.getInt("chapters"));
            assertEquals(at, c.getInt("books"), w.getInt("books"));
            assertEquals(at, c.getInt("next"), w.isNull("next") ? -1 : w.getInt("next"));
            if (c.getInt("next") >= 0) { assertEquals(at, c.getString("ref"), r.ref); assertEquals(at, "/" + c.getString("link"), r.path); }
            if (c.getInt("goal") > 0 && c.getInt("next") >= 0) { assertEquals(at, c.getString("pace").replace(" chapters", ""), r.pace); assertEquals(at, c.getString("chip"), r.title); }
        }
        assertEquals(true, cases.length() > 50);
    }
    private static Reading on(JSONObject w, String day) throws Exception { return new Reading(w, LocalDate.parse(day), 0); }
    @Test public void edges() throws Exception {
        JSONObject w = new JSONObject("{\"month\":\"2027-02\",\"length\":1,\"chapters\":0,\"books\":0,\"next\":0,\"log\":{}}");
        assertEquals("Starts tomorrow", on(w, "2027-01-31").title);
        assertEquals("Starts Feb 1", on(w, "2027-01-30").title);
        assertEquals("43 a day", on(w, "2027-01-30").pace);
        assertEquals("February is over", on(w, "2027-03-01").title);
        assertEquals("5 h old", new Reading(w, LocalDate.parse("2027-02-01"), 5).pace);
        w.put("chapters", 1189).put("books", 66).put("next", JSONObject.NULL);
        assertEquals("All read", on(w, "2027-02-10").title);
        assertEquals(null, on(w, "2027-02-10").ref);
        assertEquals("/#/", on(w, "2027-02-10").path);
    }
    @Test public void percents() { assertEquals("0 1 50 99 100", Reading.percent(0, 1189) + " " + Reading.percent(1, 1189) + " " + Reading.percent(33, 66) + " " + Reading.percent(1188, 1189) + " " + Reading.percent(66, 66)); }
    private static String rows(Reading r, int k) { StringBuilder s = new StringBuilder(); for (String[] row : r.plan(k)) s.append(String.join(" ", row)).append("; "); return s.toString(); }
    @Test public void plan() throws Exception {
        JSONObject w = new JSONObject("{\"month\":\"2027-01\",\"length\":1,\"chapters\":300,\"books\":0,\"next\":300,\"log\":{}}");
        assertEquals("Jan 7 269 chapters Reached; Jan 14 537 chapters 237 to go; ", rows(on(w, "2027-01-03"), 2));
        assertEquals("Jan 28 1074 chapters 774 to go; Jan 31 1189 chapters 889 to go; ", rows(on(w, "2027-01-31"), 2)); // the last rows stay full
        assertEquals("Jan 28 1074 chapters 774 to go; Jan 31 1189 chapters 889 to go; ", rows(on(w, "2027-02-05"), 2));
        w.put("month", "2027-02"); assertEquals(4, on(w, "2027-02-01").plan(9).length); // 28 days
        w.put("length", 3); assertEquals("Feb 28 375 chapters 75 to go; Mar 31 789 chapters 489 to go; Apr 30 1189 chapters 889 to go; ", rows(on(w, "2027-02-01"), 9));
    }
}
