package news.kassem.app;

import android.content.Context;
import android.webkit.WebView;

import com.getcapacitor.Bridge;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

/** Stores the URL from an FCM notification tap until the web UI is ready. */
@CapacitorPlugin(name = "KassemFcm")
public class KassemFcmPlugin extends Plugin {

    private static final String PREFS_NAME = "kassem_fcm";
    private static final String KEY_PENDING_URL = "pending_url";
    private static KassemFcmPlugin instance;

    @Override
    public void load() {
        super.load();
        instance = this;
    }

    public static void savePendingUrl(Context context, String url) {
        if (context == null || url == null || url.isEmpty()) return;
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString(KEY_PENDING_URL, url)
                .apply();
        emitIfReady(url);
    }

    public static void emitIfReady(String url) {
        KassemFcmPlugin plugin = instance;
        if (plugin == null || url == null) return;
        Bridge bridge = plugin.getBridge();
        WebView webView = bridge == null ? null : bridge.getWebView();
        if (webView == null) return;
        String safeUrl = JSONObject.quote(url);
        webView.post(() -> webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('kassemNotificationOpen',{detail:" + safeUrl + "}));",
                null
        ));
    }

    @PluginMethod
    public void getPendingUrl(PluginCall call) {
        String url = getContext()
                .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .getString(KEY_PENDING_URL, null);
        if (url != null) {
            getContext()
                    .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .edit()
                    .remove(KEY_PENDING_URL)
                    .apply();
        }
        JSObject result = new JSObject();
        if (url != null) result.put("url", url);
        call.resolve(result);
    }
}
