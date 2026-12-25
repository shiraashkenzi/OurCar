package il.ourcar.family;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;


import java.io.IOException;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import java.io.ByteArrayInputStream;
import java.util.Collections;
import org.json.JSONObject;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** Offline, sandboxed shell for the original tested web app. */
public final class MainActivity extends Activity {
    private static final String LOCAL_HOST = "appassets.androidplatform.net";
    private static final int CREATE_BACKUP = 201;
    private static final int OPEN_BACKUP = 202;
    private static final int MAX_BACKUP_BYTES = 4 * 1024 * 1024;
    private WebView webView;
    private String pendingBackup;

    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        webView = new WebView(this);
        setContentView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);

        webView.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return serveAsset(request.getUrl());
            }
            private boolean blocked(Uri uri) {
                return !("https".equals(uri.getScheme()) && LOCAL_HOST.equals(uri.getHost()) && uri.getPath() != null && uri.getPath().startsWith("/assets/"));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return blocked(request.getUrl());
            }
            @SuppressWarnings("deprecation")
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return blocked(Uri.parse(url));
            }
        });
        webView.addJavascriptInterface(new LocalBridge(), "AndroidBridge");
        webView.loadUrl("https://" + LOCAL_HOST + "/assets/index.html");
    }

    private WebResourceResponse serveAsset(Uri uri) {
        if (!"https".equals(uri.getScheme()) || !LOCAL_HOST.equals(uri.getHost()) ||
            uri.getPath() == null || !uri.getPath().startsWith("/assets/")) {
            return unavailable(403, "Forbidden");
        }
        String path = uri.getPath().substring("/assets/".length());
        if (path.isEmpty() || path.contains("..") || path.startsWith("/")) {
            return unavailable(404, "Not Found");
        }
        try {
            String mime = "application/octet-stream";
            if (path.endsWith(".html")) mime = "text/html";
            else if (path.endsWith(".css")) mime = "text/css";
            else if (path.endsWith(".js")) mime = "text/javascript";
            else if (path.endsWith(".json")) mime = "application/json";
            else if (path.endsWith(".webmanifest")) mime = "application/manifest+json";
            else if (path.endsWith(".png")) mime = "image/png";
            else if (path.endsWith(".svg")) mime = "image/svg+xml";
            String encoding = mime.startsWith("image/") ? null : "UTF-8";
            return new WebResourceResponse(mime, encoding, getAssets().open(path));
        } catch (IOException e) {
            return unavailable(404, "Not Found");
        }
    }

    private WebResourceResponse unavailable(int status, String text) {
        return new WebResourceResponse("text/plain", "UTF-8", status, text,
                Collections.emptyMap(), new ByteArrayInputStream(text.getBytes(StandardCharsets.UTF_8)));
    }

    private final class LocalBridge {
        @JavascriptInterface public void shareSummary(String text) {
            if (text == null || text.length() > 20000) return;
            runOnUiThread(() -> {
                Intent intent = new Intent(Intent.ACTION_SEND);
                intent.setType("text/plain");
                intent.putExtra(Intent.EXTRA_TEXT, text);
                startActivity(Intent.createChooser(intent, "שיתוף סיכום"));
            });
        }

        @JavascriptInterface public void openBackup() {
            runOnUiThread(() -> {
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                try {
                    startActivityForResult(intent, OPEN_BACKUP);
                } catch (ActivityNotFoundException e) {
                    toast("לא נמצא מנהל קבצים");
                }
            });
        }

        @JavascriptInterface public void saveBackup(String json) {
            if (json == null || json.getBytes(StandardCharsets.UTF_8).length > MAX_BACKUP_BYTES) {
                runOnUiThread(() -> toast("קובץ הגיבוי גדול מדי"));
                return;
            }
            runOnUiThread(() -> {
                if (pendingBackup != null) return;
                pendingBackup = json;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("application/json");
                intent.putExtra(Intent.EXTRA_TITLE, "our-car-backup.json");
                try {
                    startActivityForResult(intent, CREATE_BACKUP);
                } catch (ActivityNotFoundException e) {
                    pendingBackup = null;
                    toast("לא נמצא מנהל קבצים");
                }
            });
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (request == OPEN_BACKUP) {
            if (uri == null) return;
            try (InputStream input = getContentResolver().openInputStream(uri);
                 ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                if (input == null) throw new IOException("No input stream");
                byte[] buf = new byte[8192];
                int n;
                while ((n = input.read(buf)) != -1) {
                    if (out.size() + n > MAX_BACKUP_BYTES) throw new IOException("Too large");
                    out.write(buf, 0, n);
                }
                String json = new String(out.toByteArray(), StandardCharsets.UTF_8);
                webView.evaluateJavascript("window.receiveAndroidBackup(" + JSONObject.quote(json) + ")", null);
            } catch (IOException | SecurityException error) {
                toast("לא ניתן לקרוא את הגיבוי");
            }
        } else if (request == CREATE_BACKUP) {
            String json = pendingBackup;
            pendingBackup = null;
            if (uri == null || json == null) return;
            try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                if (out == null) throw new IOException("No output stream");
                out.write(json.getBytes(StandardCharsets.UTF_8));
                toast("הגיבוי נשמר");
            } catch (IOException | SecurityException error) {
                toast("לא ניתן לשמור את הגיבוי");
            }
        }
    }

    private void toast(String text) {
        Toast.makeText(this, text, Toast.LENGTH_SHORT).show();
    }

    @Override public void onBackPressed() {
        webView.evaluateJavascript("(function(){const d=document.querySelector('dialog[open]');if(d){d.close();return true;}return false;})()", result -> {
            if (!"true".equals(result)) finish();
        });
    }

    @Override protected void onDestroy() {
        if (webView != null) {
            webView.removeJavascriptInterface("AndroidBridge");
            webView.destroy();
        }
        super.onDestroy();
    }
}
