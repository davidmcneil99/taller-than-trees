package app.tallerthantrees.game;

import android.app.Activity;
import android.content.SharedPreferences;
import android.content.res.AssetManager;
import android.graphics.Color;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import android.view.Display;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * Taller Than Trees as an app. The game is a web page; this shell shows it full screen in the system web
 * view and hands it its files from inside the app, so it needs no connection and has no browser round it.
 *
 * The page is addressed as https://appassets.androidplatform.net/ (a name Google keeps for exactly this use,
 * which never leads to a real site). Every request the page makes comes through shouldInterceptRequest:
 * one for that name is answered from the app's own files, anything else is refused. The app holds no
 * network permission, so the web view could not reach the internet even if the page asked it to; answers
 * supplied here are loaded all the same.
 */
public class MainActivity extends Activity {
    private static final String TAG = "TallerThanTrees";
    private static final String HOST = "appassets.androidplatform.net";
    private static final String ORIGIN = "https://" + HOST;
    // asks the game to pause and go quiet / to let its sound back (both do nothing if the game is not up yet)
    private static final String JS_SLEEP = "(function(){try{var g=window.__G;if(g){g.pause();g.last=0;if(g.audio&&g.audio.sleep)g.audio.sleep();}}catch(e){}})()";
    private static final String JS_WAKE = "(function(){try{var g=window.__G;if(g&&g.audio&&g.audio.wake)g.audio.wake();}catch(e){}})()";
    private static final String JS_PAUSE = "(function(){try{var g=window.__G;if(g)g.pause();}catch(e){}})()";

    private static long lastGone; // when the page's process was last lost (kept across a restart of the screen)

    private WebView web;
    private long lastBack;
    private volatile int maxHz; // the fastest the panel can refresh at its present resolution

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_FULLSCREEN);
        WebView.setWebContentsDebuggingEnabled(true);
        setVolumeControlStream(AudioManager.STREAM_MUSIC); // the volume keys set the game's sound from the start
        // A fast panel (120 Hz) is held at 60 unless the game's own setting asks for its full rate: an even pace the
        // phone keeps up without heating, where otherwise the panel hops between 60 and 120 as the screen is touched.
        maxHz = applyRate(false);

        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(13, 10, 20));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        // holding a thumb down is how the game charges a blow and guards: it must never count as a long press
        web.setLongClickable(false);
        web.setHapticFeedbackEnabled(false);
        web.setOnLongClickListener(new View.OnLongClickListener() {
            @Override
            public boolean onLongClick(View v) {
                return true;
            }
        });
        web.setFocusable(true);
        web.setFocusableInTouchMode(true);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true); // the game keeps its progress in local storage
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setTextZoom(100);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);

        web.setWebViewClient(new Files(this, getAssets()));
        // the game hands its progress to the app as well as to the page's own storage (see Shell)
        web.addJavascriptInterface(new Shell(this, getSharedPreferences("save", MODE_PRIVATE)), "Shell");
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage m) {
                Log.d(TAG, m.message() + " (" + m.sourceId() + ":" + m.lineNumber() + ")");
                return true;
            }
        });
        setContentView(web);
        web.loadUrl(ORIGIN + "/index.html");
        web.requestFocus();
        immersive();
    }

    /** Status and navigation bars stay away; a swipe from an edge shows them for a moment. */
    private void immersive() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        // (the notification shade and the power menu take the focus without pausing the app: the game pauses for them)
        if (hasFocus) immersive(); else web.evaluateJavascript(JS_PAUSE, null);
    }

    @Override
    protected void onPause() {
        // another app comes to the front, or the screen goes off: the game pauses itself and falls silent
        web.evaluateJavascript(JS_SLEEP, null);
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        web.evaluateJavascript(JS_WAKE, null);
        immersive();
    }

    @Override
    protected void onDestroy() {
        web.stopLoading();
        if (web.getParent() instanceof ViewGroup) ((ViewGroup) web.getParent()).removeView(web);
        web.destroy();
        super.onDestroy();
    }

    /** Back pauses the game; a second press soon after puts the app away (it is not closed, so the run waits). */
    @Override
    public void onBackPressed() {
        long now = System.currentTimeMillis();
        if (now - lastBack < 2500) {
            moveTaskToBack(true);
            return;
        }
        lastBack = now;
        web.evaluateJavascript(JS_PAUSE, null);
        Toast.makeText(this, R.string.back_again, Toast.LENGTH_SHORT).show();
    }

    /**
     * Android has taken back the page's process to free memory, or it crashed. Left unanswered that closes the
     * whole app; instead the screen starts again from the title, with progress kept. Twice in a quarter of a
     * minute means it cannot stay up, and the app closes rather than loop.
     */
    void pageLost() {
        long now = System.currentTimeMillis();
        boolean again = now - lastGone < 15000;
        lastGone = now;
        if (again) finish(); else recreate();
    }

    /**
     * Sets the panel's pace for this window: its mode nearest 60 refreshes a second, or its fastest. Only modes at
     * the present resolution are considered. Returns the fastest rate there is, rounded, for the game's menu.
     */
    int applyRate(boolean full) {
        int fastest = 60;
        try {
            Display display = getWindowManager().getDefaultDisplay();
            Display.Mode now = display.getMode();
            Display.Mode pick = null;
            for (Display.Mode m : display.getSupportedModes()) {
                if (m.getPhysicalWidth() != now.getPhysicalWidth() || m.getPhysicalHeight() != now.getPhysicalHeight()) continue;
                fastest = Math.max(fastest, Math.round(m.getRefreshRate()));
                if (pick == null) {
                    pick = m;
                    continue;
                }
                float a = m.getRefreshRate();
                float b = pick.getRefreshRate();
                if (full ? a > b + 0.5f : Math.abs(a - 60f) < Math.abs(b - 60f) - 0.5f) pick = m;
            }
            if (pick != null) {
                WindowManager.LayoutParams lp = getWindow().getAttributes();
                if (lp.preferredDisplayModeId != pick.getModeId()) {
                    lp.preferredDisplayModeId = pick.getModeId();
                    getWindow().setAttributes(lp);
                }
            }
        } catch (RuntimeException e) {
            Log.w(TAG, "the panel's pace was left as it is", e);
        }
        return fastest;
    }

    /**
     * What the page may ask of the app: keep and return the saved progress, say how fast the panel can go, and set
     * its pace. Nothing else is open to the page.
     */
    public static final class Shell {
        private final MainActivity activity;
        private final SharedPreferences store;

        Shell(MainActivity activity, SharedPreferences store) {
            this.activity = activity;
            this.store = store;
        }

        @JavascriptInterface
        public int maxRate() {
            return activity.maxHz;
        }

        @JavascriptInterface
        public void rate(final int full) {
            activity.runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    activity.applyRate(full != 0);
                }
            });
        }

        @JavascriptInterface
        public String load() {
            return store.getString("meta", null);
        }

        @JavascriptInterface
        public void save(String meta) {
            if (meta != null && meta.length() < 200000) store.edit().putString("meta", meta).apply();
        }
    }

    /** Answers the page's requests from the files packed into the app. */
    private static final class Files extends WebViewClient {
        private final MainActivity activity;
        private final AssetManager assets;

        Files(MainActivity activity, AssetManager assets) {
            this.activity = activity;
            this.assets = assets;
        }

        // (Not marked as an override: the library this is compiled against is older than the call. On the phone,
        // Android 8 and later, it is one.)
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            Log.w(TAG, "the page's process is gone");
            activity.pageLost();
            return true;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            if (u != null && "https".equals(u.getScheme()) && HOST.equals(u.getHost())) return open(u.getPath());
            return answer(403, "Refused");
        }

        // the page has no links that lead away, but if anything tries to, it stays where it is
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            return url == null || !url.startsWith(ORIGIN + "/");
        }

        private WebResourceResponse open(String path) {
            if (path == null || path.length() < 2) path = "/index.html";
            String name = path.substring(1);
            if (name.contains("..") || name.startsWith("/")) return answer(404, "Not Found");
            try {
                InputStream in = assets.open(name, AssetManager.ACCESS_STREAMING);
                String type = type(name);
                boolean text = type.startsWith("text/") || type.equals("application/json") || type.equals("image/svg+xml");
                Map<String, String> head = new HashMap<String, String>();
                head.put("Cache-Control", "no-cache");
                return new WebResourceResponse(type, text ? "utf-8" : null, 200, "OK", head, in);
            } catch (IOException e) {
                Log.w(TAG, "no such file in the app: " + name);
                return answer(404, "Not Found");
            }
        }

        private static WebResourceResponse answer(int code, String reason) {
            return new WebResourceResponse("text/plain", "utf-8", code, reason, new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
        }

        private static String type(String name) {
            int dot = name.lastIndexOf('.');
            String ext = dot < 0 ? "" : name.substring(dot + 1).toLowerCase();
            if (ext.equals("html")) return "text/html";
            if (ext.equals("js") || ext.equals("mjs")) return "text/javascript"; // (module scripts are refused under any other type)
            if (ext.equals("css")) return "text/css";
            if (ext.equals("json")) return "application/json";
            if (ext.equals("woff2")) return "font/woff2";
            if (ext.equals("png")) return "image/png";
            if (ext.equals("jpg") || ext.equals("jpeg")) return "image/jpeg";
            if (ext.equals("svg")) return "image/svg+xml";
            if (ext.equals("txt")) return "text/plain";
            return "application/octet-stream";
        }
    }
}
