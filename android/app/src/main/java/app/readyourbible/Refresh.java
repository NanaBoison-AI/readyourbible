package app.readyourbible;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.time.LocalDate;
import org.json.JSONObject;

/** Brings the widget new counts when there is a connection, such as chapters that were read on another device. */
public final class Refresh extends JobService {
    private static final int NOW = 1, OFTEN = 2;

    static void now(Context c) { // at once on Android 12 and later, unless the phone has had enough of those
        if (Build.VERSION.SDK_INT < 31 || jobs(c).schedule(job(c, NOW).setExpedited(true).build()) != JobScheduler.RESULT_SUCCESS) jobs(c).schedule(job(c, NOW).build());
    }
    static void often(Context c) { if (jobs(c).getPendingJob(OFTEN) == null) jobs(c).schedule(job(c, OFTEN).setPeriodic(30 * 60 * 1000).setPersisted(true).build()); }
    static void stop(Context c) { jobs(c).cancel(NOW); jobs(c).cancel(OFTEN); }
    private static JobScheduler jobs(Context c) { return c.getSystemService(JobScheduler.class); }
    private static JobInfo.Builder job(Context c, int id) { return new JobInfo.Builder(id, new ComponentName(c, Refresh.class)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY); }

    @Override public boolean onStartJob(JobParameters p) {
        Store store = new Store(this);
        String key = store.key(), had = store.counts();
        if (key.isEmpty()) return false;
        new Thread(() -> {
            try {
                String got = fetch(getString(R.string.site) + "/w/" + key);
                if (got != null) new Reading(new JSONObject(got), LocalDate.now(), 0); // never save an answer that can't be drawn
                if (store.key().equals(key) && store.counts().equals(had)) store.save(got == null ? "" : key, got == null ? "" : got); // unless the app brought something newer meanwhile
            } catch (Exception e) { /* keeps the last counts, and tries again next time */ }
            Widget.drawAll(this);
            jobFinished(p, false);
        }).start();
        return true;
    }
    @Override public boolean onStopJob(JobParameters p) { return false; }

    /** Null when the key no longer exists, because the account was deleted. */
    private static String fetch(String url) throws IOException {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        try {
            h.setConnectTimeout(10000); h.setReadTimeout(10000); h.setInstanceFollowRedirects(false); h.setUseCaches(false);
            int status = h.getResponseCode();
            if (status == 404) return null;
            if (status != 200) throw new IOException("status " + status);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            try (InputStream in = h.getInputStream()) { byte[] b = new byte[4096]; for (int n; (n = in.read(b)) > 0 && out.size() < 20000; ) out.write(b, 0, n); }
            return out.toString("UTF-8");
        } finally { h.disconnect(); }
    }
}
