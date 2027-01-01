package news.kassem.app;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(ShareCardPlugin.class);
        registerPlugin(KassemFcmPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        handleNotificationIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleNotificationIntent(intent);
    }

    private void handleNotificationIntent(Intent intent) {
        if (intent == null) return;
        String url = intent.getStringExtra("url");
        if (url == null || url.isEmpty()) url = intent.getDataString();
        if (url != null && (url.startsWith("/") || url.startsWith("https://") || url.startsWith("http://"))) {
            KassemFcmPlugin.savePendingUrl(this, url);
        }
    }
}
