package com.mosaicbloom.game;

import android.annotation.SuppressLint;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.Base64;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.core.content.FileProvider;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewAssetLoader;

import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;
import com.google.android.ump.ConsentInformation;
import com.google.android.ump.ConsentRequestParameters;
import com.google.android.ump.UserMessagingPlatform;

import java.io.File;
import java.io.FileOutputStream;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Hosts the HTML5 game from app assets (served on a secure local origin so
 * localStorage persists) and exposes a tiny native bridge for haptics and sharing.
 */
public class MainActivity extends ComponentActivity {
    private static final String START_URL = "https://appassets.androidplatform.net/assets/www/index.html";
    private WebView web;

    // ---- ads state (touched on the main thread; `rewarded` read from the JS thread) ----
    private ConsentInformation consent;
    private final AtomicBoolean adsStarted = new AtomicBoolean(false);
    private volatile RewardedAd rewarded;
    private boolean loadingAd = false;
    private boolean earnedReward = false;
    private int loadRetries = 0;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        goImmersive();

        web = new WebView(this);
        web.setBackgroundColor(0xFF12142B);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100); // ignore system font scaling so the layout stays intact

        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if ("appassets.androidplatform.net".equals(u.getHost())) return false;
                openExternal(u);
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(), "AndroidBridge");

        if (savedInstanceState != null) web.restoreState(savedInstanceState);
        else web.loadUrl(START_URL);

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                web.evaluateJavascript("window.onAndroidBack ? window.onAndroidBack() : false", value -> {
                    if (!"true".equals(value)) {
                        setEnabled(false);
                        getOnBackPressedDispatcher().onBackPressed();
                        setEnabled(true);
                    }
                });
            }
        });

        gatherConsentThenStartAds();
    }

    // ---------------- Ads: consent (UMP) -> init -> preload rewarded ----------------

    /** Shows Google's consent form where the law requires it (EEA/UK/Switzerland), then starts ads. */
    private void gatherConsentThenStartAds() {
        consent = UserMessagingPlatform.getConsentInformation(this);
        consent.requestConsentInfoUpdate(this, new ConsentRequestParameters.Builder().build(),
                () -> UserMessagingPlatform.loadAndShowConsentFormIfRequired(this, formError -> {
                    if (consent.canRequestAds()) startAds();
                }),
                requestError -> { /* offline or misconfigured: try with any consent we already have */ });
        // A consent decision from a previous launch lets ads start right away.
        if (consent.canRequestAds()) startAds();
    }

    private void startAds() {
        if (!adsStarted.compareAndSet(false, true)) return;
        new Thread(() -> {
            MobileAds.initialize(this, status -> {});
            runOnUiThread(this::loadRewarded);
        }).start();
    }

    private void loadRewarded() {
        if (loadingAd || rewarded != null || isFinishing()) return;
        loadingAd = true;
        RewardedAd.load(this, BuildConfig.REWARDED_AD_UNIT, new AdRequest.Builder().build(), new RewardedAdLoadCallback() {
            @Override
            public void onAdLoaded(RewardedAd ad) {
                loadingAd = false;
                loadRetries = 0;
                rewarded = ad;
            }

            @Override
            public void onAdFailedToLoad(LoadAdError error) {
                loadingAd = false;
                rewarded = null;
                // Back off: 5s, 10s, 20s ... capped at 2 min.
                long delay = Math.min(120_000L, 5_000L << Math.min(loadRetries++, 5));
                web.postDelayed(MainActivity.this::loadRewarded, delay);
            }
        });
    }

    private void showRewarded() {
        RewardedAd ad = rewarded;
        if (ad == null) {
            sendRewardResult("unavailable");
            loadRewarded();
            return;
        }
        rewarded = null;
        earnedReward = false;
        ad.setFullScreenContentCallback(new FullScreenContentCallback() {
            @Override
            public void onAdDismissedFullScreenContent() {
                sendRewardResult(earnedReward ? "earned" : "skipped");
                loadRewarded();
            }

            @Override
            public void onAdFailedToShowFullScreenContent(AdError adError) {
                sendRewardResult("unavailable");
                loadRewarded();
            }
        });
        ad.show(this, rewardItem -> earnedReward = true);
    }

    /** Tells the game how the ad ended: "earned", "skipped" or "unavailable". */
    private void sendRewardResult(String result) {
        if (web != null) web.evaluateJavascript("window.onRewardedResult && window.onRewardedResult('" + result + "')", null);
    }

    private void goImmersive() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), true);
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        c.hide(WindowInsetsCompat.Type.systemBars());
        c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) goImmersive();
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (web != null) web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (web != null) web.saveState(outState);
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.removeJavascriptInterface("AndroidBridge");
            web.destroy();
        }
        super.onDestroy();
    }

    private void openExternal(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException ignored) {
        }
    }

    /** Methods callable from JavaScript as window.AndroidBridge.*. */
    public class Bridge {
        private Vibrator vibrator() {
            return (Vibrator) getSystemService(VIBRATOR_SERVICE);
        }

        @JavascriptInterface
        public void vibrate(long ms) {
            Vibrator v = vibrator();
            if (v == null || !v.hasVibrator() || ms <= 0) return;
            v.vibrate(VibrationEffect.createOneShot(Math.min(ms, 400), VibrationEffect.DEFAULT_AMPLITUDE));
        }

        /** Comma-separated on/off/on... durations in ms, e.g. "20,30,40". */
        @JavascriptInterface
        public void vibratePattern(String pattern) {
            Vibrator v = vibrator();
            if (v == null || !v.hasVibrator() || pattern == null) return;
            String[] parts = pattern.split(",");
            long[] timings = new long[parts.length + 1];
            timings[0] = 0;
            try {
                for (int i = 0; i < parts.length; i++) timings[i + 1] = Math.min(400, Long.parseLong(parts[i].trim()));
            } catch (NumberFormatException e) {
                return;
            }
            v.vibrate(VibrationEffect.createWaveform(timings, -1));
        }

        /** Shares a PNG (base64, no data: prefix) plus text through the system share sheet. */
        @JavascriptInterface
        public void share(String text, String pngBase64) {
            runOnUiThread(() -> {
                Intent send = new Intent(Intent.ACTION_SEND);
                send.putExtra(Intent.EXTRA_TEXT, text);
                try {
                    byte[] png = Base64.decode(pngBase64, Base64.DEFAULT);
                    File dir = new File(getCacheDir(), "share");
                    //noinspection ResultOfMethodCallIgnored
                    dir.mkdirs();
                    File f = new File(dir, "mosaic-bloom.png");
                    try (FileOutputStream out = new FileOutputStream(f)) {
                        out.write(png);
                    }
                    Uri uri = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".fileprovider", f);
                    send.setType("image/png");
                    send.putExtra(Intent.EXTRA_STREAM, uri);
                    send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                } catch (Exception e) {
                    send.setType("text/plain");
                }
                try {
                    startActivity(Intent.createChooser(send, getString(R.string.share_title)));
                } catch (ActivityNotFoundException ignored) {
                }
            });
        }

        /** True when a rewarded ad is loaded and can be shown immediately. */
        @JavascriptInterface
        public boolean isRewardedReady() {
            return rewarded != null;
        }

        /** Shows the rewarded ad; the outcome arrives via window.onRewardedResult(result). */
        @JavascriptInterface
        public void showRewarded() {
            runOnUiThread(MainActivity.this::showRewarded);
        }

        /** Whether the user must be offered a way to change their ad-consent choice. */
        @JavascriptInterface
        public boolean isPrivacyOptionsRequired() {
            return consent != null && consent.getPrivacyOptionsRequirementStatus()
                    == ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED;
        }

        @JavascriptInterface
        public void showPrivacyOptions() {
            runOnUiThread(() -> UserMessagingPlatform.showPrivacyOptionsForm(MainActivity.this, formError -> {
                if (consent.canRequestAds()) startAds();
            }));
        }

        @JavascriptInterface
        public void rateApp() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + getPackageName())));
                } catch (ActivityNotFoundException e) {
                    openExternal(Uri.parse("https://play.google.com/store/apps/details?id=" + getPackageName()));
                }
            });
        }
    }
}
