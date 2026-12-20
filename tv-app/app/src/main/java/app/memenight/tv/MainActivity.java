package app.memenight.tv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;

/**
 * Meme Night on Android TV: the game's shared TV screen, full screen.
 *
 * The game itself is the web app. This shell adds what a TV browser can't:
 * it keeps the screen awake between rounds, launches from the TV's app row,
 * retries when the network drops, survives renderer crashes, and passes the
 * remote's D-pad to the page (which moves focus between buttons itself).
 */
public class MainActivity extends Activity {

    private static final long RETRY_DELAY_MS = 5000;
    /** Coming back after this long reloads the page, so the TV picks up website updates. */
    private static final long STALE_AFTER_MS = 15 * 60 * 1000;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable retry = this::loadGame;

    private FrameLayout root;
    private WebView webView;
    private TextView status;
    private boolean mainFrameFailed;
    private long pausedAt;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // The TV sits idle while everyone types on their phones: don't let the screensaver take over.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.table));
        setContentView(root);

        status = new TextView(this);
        status.setTextColor(getColor(R.color.mist));
        status.setTextSize(TypedValue.COMPLEX_UNIT_SP, 22);
        status.setGravity(Gravity.CENTER);
        status.setLineSpacing(0, 1.2f);
        int pad = (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, 48, getResources().getDisplayMetrics());
        status.setPadding(pad, pad, pad, pad);

        createWebView();
        hideSystemUi();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void createWebView() {
        webView = new WebView(this);
        webView.setBackgroundColor(getColor(R.color.table));

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        // localStorage keeps this TV's room, so restarting the app rejoins the same game.
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        // The web app looks for this to hide controls that make no sense inside the app.
        settings.setUserAgentString(settings.getUserAgentString() + " MemeNightTV/" + BuildConfig.VERSION_NAME);

        webView.setWebViewClient(new GameClient());
        webView.setFocusable(true);
        webView.setFocusableInTouchMode(true);

        root.removeAllViews();
        root.addView(webView, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        root.addView(status, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        showStatus(getString(R.string.connecting));

        loadGame();
        webView.requestFocus();
    }

    private void loadGame() {
        if (webView != null) webView.loadUrl(BuildConfig.START_URL);
    }

    private void showStatus(String text) {
        status.setText(text);
        status.setVisibility(View.VISIBLE);
    }

    private final class GameClient extends WebViewClient {
        private final String gameHost = Uri.parse(BuildConfig.START_URL).getHost();

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            // Stay on the game's own site. Most TVs have no browser to hand other links to.
            return !gameHost.equals(request.getUrl().getHost());
        }

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
            mainFrameFailed = false;
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (!mainFrameFailed) status.setVisibility(View.GONE);
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (!request.isForMainFrame()) return;
            mainFrameFailed = true;
            view.stopLoading();
            showStatus(getString(R.string.offline));
            handler.removeCallbacks(retry);
            handler.postDelayed(retry, RETRY_DELAY_MS);
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            // The page's renderer crashed or was killed for memory. Rebuild it instead of closing the app.
            root.removeView(webView);
            webView.destroy();
            createWebView();
            return true;
        }
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK && webView != null && webView.canGoBack()) {
            webView.goBack();
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    @SuppressWarnings("deprecation")
    private void hideSystemUi() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.systemBars());
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView == null) return;
        webView.onResume();
        // The room is kept in localStorage, so a reload rejoins the same game with the latest site.
        if (pausedAt > 0 && System.currentTimeMillis() - pausedAt > STALE_AFTER_MS) loadGame();
        pausedAt = 0;
    }

    @Override
    protected void onPause() {
        pausedAt = System.currentTimeMillis();
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacks(retry);
        if (webView != null) {
            root.removeView(webView);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
