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
            Reading r = Reading.of(w, LocalDate.parse(c.getString("day")));
            String at = "case " + i + " " + c.getString("day");
            assertEquals(at, c.getInt("n"), w.getInt("chapters"));
            assertEquals(at, c.getInt("books"), w.getInt("books"));
            assertEquals(at, c.getInt("next"), w.isNull("next") ? -1 : w.getInt("next"));
            if (c.getInt("next") >= 0) { assertEquals(at, c.getString("ref"), r.title); assertEquals(at, "/" + c.getString("link"), r.path); }
            if (c.getInt("goal") > 0 && c.getInt("next") >= 0) assertEquals(at, c.getString("pace"), r.today);
        }
        assertEquals(true, cases.length() > 50);
    }
    @Test public void edges() throws Exception {
        JSONObject w = new JSONObject("{\"month\":\"2027-02\",\"length\":1,\"chapters\":0,\"books\":0,\"next\":0,\"log\":{}}");
        assertEquals("Your plan starts tomorrow", Reading.of(w, LocalDate.parse("2027-01-31")).today);
        assertEquals("Your plan starts in 2 days", Reading.of(w, LocalDate.parse("2027-01-30")).today);
        assertEquals("1,189 chapters left. Your plan is over", Reading.of(w, LocalDate.parse("2027-03-01")).today);
        w.put("chapters", 1189).put("books", 66).put("next", JSONObject.NULL);
        assertEquals("Finished", Reading.of(w, LocalDate.parse("2027-02-10")).title);
        assertEquals("/#/", Reading.of(w, LocalDate.parse("2027-02-10")).path);
        assertEquals("1,189 of 1,189 chapters, 66 books", Reading.of(w, LocalDate.parse("2027-02-10")).total);
    }
}
