package it.fitlog.app;

import android.Manifest;
import android.app.Activity;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.*;
import android.webkit.*;
import android.widget.Toast;
import java.io.*;
import java.nio.charset.StandardCharsets;

public class MainActivity extends Activity {
    private static final String ORIGIN = "https://fitlog.local/";
    private WebView web;
    private ValueCallback<Uri[]> chooser;
    private String pendingExport;
    private Intent pendingGps;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        if (!GpsService.alive && "running".equals(GpsService.read(this).optString("status"))) {
            org.json.JSONObject interrupted = GpsService.read(this);
            try {
                interrupted.put("status", "paused"); interrupted.put("partial", true);
                interrupted.put("accumulated", interrupted.optDouble("seconds", 0));
                interrupted.put("signal", "Tracciamento interrotto. Riprendi per continuare.");
                GpsService.prefs(this).edit().putString("session", interrupted.toString()).commit();
            } catch (org.json.JSONException ignored) {}
        }
        web = new WebView(this);
        setContentView(web);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.addJavascriptInterface(new Bridge(), "FitLogAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !request.getUrl().toString().startsWith(ORIGIN);
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!"https".equals(uri.getScheme()) || !"fitlog.local".equals(uri.getHost())) return denied();
                String path = uri.getPath();
                if (path == null || path.equals("/")) path = "/index.html";
                if (path.contains("..")) return denied();
                String mime = path.endsWith(".js") ? "application/javascript" : path.endsWith(".css") ? "text/css" :
                    path.endsWith(".png") ? "image/png" : path.endsWith(".webmanifest") ? "application/manifest+json" : "text/html";
                try { return new WebResourceResponse(mime, "UTF-8", getAssets().open("web" + path)); }
                catch (IOException e) { return denied(); }
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (chooser != null) chooser.onReceiveValue(null);
                chooser = callback;
                try { startActivityForResult(params.createIntent(), 10); }
                catch (ActivityNotFoundException e) { chooser.onReceiveValue(null); chooser = null; }
                return true;
            }
        });
        web.loadUrl(ORIGIN);
    }
    private WebResourceResponse denied() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found", java.util.Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }
    private void runGps(Intent intent) {
        try {
            if ("start".equals(intent.getAction()) || "resume".equals(intent.getAction())) startForegroundService(intent);
            else startService(intent);
        } catch (RuntimeException e) { Toast.makeText(this, "Impossibile avviare il GPS", Toast.LENGTH_LONG).show(); }
    }
    private class Bridge {
        @JavascriptInterface public String gpsState() { return GpsService.read(MainActivity.this).toString(); }
        @JavascriptInterface public void gpsCommand(String action, String activity, String date, String categoryId) {
            runOnUiThread(() -> {
                if (!java.util.Arrays.asList("start", "pause", "resume", "finish", "clear").contains(action)) return;
                Intent intent = new Intent(MainActivity.this, GpsService.class).setAction(action).putExtra("activity", activity)
                    .putExtra("date", date).putExtra("categoryId", categoryId);
                if (("start".equals(action) || "resume".equals(action)) && checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
                    pendingGps = intent;
                    requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, 20);
                } else runGps(intent);
            });
        }
        @JavascriptInterface public void saveFile(String filename, String contents, String mime) {
            runOnUiThread(() -> {
                if (pendingExport != null) return;
                pendingExport = contents;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(mime.split(";")[0]).putExtra(Intent.EXTRA_TITLE, filename);
                try { startActivityForResult(intent, 11); }
                catch (ActivityNotFoundException e) { pendingExport = null; Toast.makeText(MainActivity.this, "Salvataggio non disponibile", Toast.LENGTH_LONG).show(); }
            });
        }
    }
    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == 20 && pendingGps != null) {
            if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
                runGps(pendingGps);
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 21);
            } else Toast.makeText(this, "Per il cardio consenti la posizione precisa", Toast.LENGTH_LONG).show();
            pendingGps = null;
        }
    }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == 10 && chooser != null) { chooser.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data)); chooser = null; }
        if (request == 11) {
            if (result == RESULT_OK && data != null && pendingExport != null) {
                try (OutputStream out = getContentResolver().openOutputStream(data.getData())) {
                    if (out == null) throw new IOException();
                    out.write(pendingExport.getBytes(StandardCharsets.UTF_8));
                    Toast.makeText(this, "File salvato", Toast.LENGTH_SHORT).show();
                } catch (IOException e) { Toast.makeText(this, "Salvataggio fallito", Toast.LENGTH_LONG).show(); }
            }
            pendingExport = null;
        }
    }
    @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
}
