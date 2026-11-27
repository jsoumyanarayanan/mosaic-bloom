# Keep the JavaScript bridge methods callable from the WebView.
-keepattributes JavascriptInterface
-keepclassmembers class com.mosaicbloom.game.MainActivity$Bridge {
    @android.webkit.JavascriptInterface <methods>;
}
