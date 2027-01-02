package app.readyourbible;

import android.app.Activity;
import android.app.AlertDialog;
import android.appwidget.AppWidgetManager;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.window.OnBackInvokedDispatcher;
import org.json.JSONException;
import org.json.JSONObject;
import org.json.JSONTokener;

/** The website, full screen. It also hands the widget what the reader has read. */
public final class MainActivity extends Activity {
    // The share sheet, which a WebView doesn't have by itself. invite() in src/app.js uses it when it is there
    private static final String SHARE = "if (!navigator.share) navigator.share = d => { Phone.share([d.text, d.url].filter(Boolean).join(' ')); return Promise.resolve(); };";
    private WebView web;
    private LinearLayout offline;
    private String home;
    private boolean failed;
    private TextView said;
    private static long gone; // when the page last crashed

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        home = getString(R.string.site);
        FrameLayout all = new FrameLayout(this);
        all.setBackgroundColor(getColor(R.color.black));
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.black));
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.addJavascriptInterface(new Phone(), "Phone");
        web.setWebChromeClient(new WebChromeClient()); // for the confirm boxes
        web.setWebViewClient(new Client());
        all.addView(web, new FrameLayout.LayoutParams(-1, -1));
        all.addView(offline = offline(), new FrameLayout.LayoutParams(-1, -2, Gravity.CENTER));
        setContentView(all);
        if (Build.VERSION.SDK_INT >= 30) { // keep the page clear of the status bar, the camera and the keyboard
            getWindow().setDecorFitsSystemWindows(false);
            all.setOnApplyWindowInsetsListener((v, in) -> { Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime()); v.setPadding(i.left, i.top, i.right, i.bottom); return WindowInsets.CONSUMED; });
        }
        if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        web.loadUrl(target(getIntent(), home + "/"));
        if (Widget.any(this)) Refresh.often(this); // in case the phone stopped it to save battery
    }

    /** Only ever a page of the website itself. */
    private String target(Intent i, String or) { Uri u = i.getData(); return u != null && ours(u) ? u.toString() : or; }
    private boolean ours(Uri u) { return home.equals(u.getScheme() + "://" + u.getAuthority()); }

    @Override protected void onNewIntent(Intent i) { // from the widget or an invite link, with the app open already
        super.onNewIntent(i);
        String to = target(i, null);
        if (to == null) return;
        if (web.getParent() == null) { setIntent(i); recreate(); } // it had crashed
        else if (to.startsWith(home + "/#") && !failed) web.evaluateJavascript("location.hash = " + JSONObject.quote(to.substring(home.length() + 1)), null); // no reload
        else web.loadUrl(to);
    }

    private void back() { if (!failed && web.canGoBack()) web.goBack(); else moveTaskToBack(true); }
    @android.annotation.SuppressLint("GestureBackNavigation") @Override public void onBackPressed() { back(); } // Android 12 and earlier. Later ones use the line in onCreate

    @Override protected void onPause() { super.onPause(); tellWidget(); CookieManager.getInstance().flush(); }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }

    /** Reads what the web app saved on the phone. Only the widget key and the counts are kept. */
    private void tellWidget() {
        if (failed || web.getUrl() == null || !ours(Uri.parse(web.getUrl()))) return;
        web.evaluateJavascript("localStorage.getItem('me')", result -> {
            try {
                Object text = new JSONTokener(result).nextValue(), me = text instanceof String ? new JSONTokener((String) text).nextValue() : null;
                boolean in = me instanceof JSONObject;
                if (new Store(this).save(in ? ((JSONObject) me).getString("widget") : "", in ? Reading.fromApp((JSONObject) me).toString() : "")) Widget.drawAll(this);
                if (in) offerWidget();
            } catch (JSONException e) { /* the widget keeps what it had */ }
        });
    }

    /** Once, after the first chapter: most people don't know that an app has a widget. */
    private void offerWidget() {
        AppWidgetManager m = getSystemService(AppWidgetManager.class);
        Store store = new Store(this);
        if (store.offered() || isFinishing() || !hasWindowFocus() || Widget.any(this) || !m.isRequestPinAppWidgetSupported()) return;
        try { if (new JSONObject(store.counts()).getInt("chapters") == 0) return; } catch (JSONException e) { return; }
        store.setOffered();
        new AlertDialog.Builder(this).setTitle("Add the widget?").setMessage("See your progress and read on from your Home screen. For another size, touch and hold the Home screen, then tap Widgets.")
            .setPositiveButton("Add widget", (d, w) -> m.requestPinAppWidget(new ComponentName(this, Widget.class), null, null)).setNegativeButton("Not now", null).show();
    }

    private LinearLayout offline() {
        int pad = Math.round(24 * getResources().getDisplayMetrics().density);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL); box.setGravity(Gravity.CENTER); box.setPadding(pad, pad, pad, pad); box.setVisibility(View.GONE);
        TextView t = said = new TextView(this);
        t.setText("No connection. Check your internet and try again."); t.setTextSize(18); t.setTextColor(0xffffffff); t.setGravity(Gravity.CENTER); t.setPadding(0, 0, 0, pad);
        Button b = new Button(this);
        b.setText("Try again"); b.setAllCaps(false); b.setTextSize(17); b.setTextColor(getColor(R.color.black)); b.setBackgroundResource(R.drawable.widget_button); b.setPadding(pad, 0, pad, 0);
        b.setOnClickListener(v -> { if (web.getParent() == null) recreate(); else web.reload(); });
        box.addView(t); box.addView(b, new ViewGroup.LayoutParams(-2, pad * 2));
        return box;
    }

    private final class Phone {
        @JavascriptInterface public void share(String text) {
            runOnUiThread(() -> startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null)));
        }
    }

    private final class Client extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            if (ours(r.getUrl())) return false;
            try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl()).addCategory(Intent.CATEGORY_BROWSABLE)); } catch (ActivityNotFoundException e) { /* nothing on the phone opens it */ }
            return true; // other sites never open in here
        }
        @Override public void onPageStarted(WebView v, String url, android.graphics.Bitmap icon) { failed = false; }
        @Override public void onPageFinished(WebView v, String url) {
            web.setVisibility(failed ? View.INVISIBLE : View.VISIBLE); offline.setVisibility(failed ? View.VISIBLE : View.GONE);
            if (!failed) { v.evaluateJavascript(SHARE, null); tellWidget(); }
        }
        @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) { if (r.isForMainFrame()) failed = true; }
        @Override public void doUpdateVisitedHistory(WebView v, String url, boolean again) { tellWidget(); } // each screen, such as the one after Done
        @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { // the page crashed, or Android needed the memory
            long now = android.os.SystemClock.elapsedRealtime();
            boolean again = now - gone < 60000 && gone > 0;
            gone = now; failed = true;
            ((ViewGroup) web.getParent()).removeView(web);
            if (again) { said.setText("The page stopped working. Update Android System WebView in the Play Store, then try again."); offline.setVisibility(View.VISIBLE); } else recreate(); // not over and over
            return true;
        }
    }
}
