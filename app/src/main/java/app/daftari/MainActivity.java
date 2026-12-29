package app.daftari;

import android.Manifest;
import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Message;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.Arrays;

/** غلاف معلّم: بيفتح التطبيق كامل، وبيوصل الكاميرا والطباعة والواتساب والملفات بالتلفون. */
public class MainActivity extends Activity {
  static final String HOST = "mahmoudalghouty-sudo.github.io";
  static final String HOME = "https://" + HOST + "/daftari/";
  static final int CAM = 1, FILE = 2;
  private WebView web;
  private WebView printer; // لازم يضل محفوظ لحد ما تخلص الطباعة
  private PermissionRequest camAsk;
  private ValueCallback<Uri[]> fileAsk;

  // بيوصل الطباعة وحفظ الملفات، لأن شاشة الويب جوّا التطبيق ما بتعملهم لحالها
  static final String SHIM = "(function(){if(window.__shell)return;window.__shell=1;var A=window.DaftariApp,o=window.open;"
    + "window.open=function(u){if(u){return o.apply(window,arguments)}var h='';"
    + "return{closed:false,focus:function(){},print:function(){},close:function(){},document:{open:function(){h=''},write:function(x){h+=x},close:function(){A.print(h)}}}};"
    + "document.addEventListener('click',function(e){var a=e.target&&e.target.closest&&e.target.closest('a[download]');if(!a||a.href.indexOf('blob:')!==0)return;e.preventDefault();e.stopPropagation();"
    + "var n=a.download;fetch(a.href).then(function(r){return r.blob()}).then(function(b){var f=new FileReader();f.onload=function(){A.save(n,b.type||'application/octet-stream',String(f.result).split(',')[1]||'')};f.readAsDataURL(b)}).catch(function(){A.failed()})},true)})()";

  static boolean ours(Uri u) { return u != null && "https".equals(u.getScheme()) && HOST.equals(u.getHost()) && u.getPath() != null && u.getPath().startsWith("/daftari"); }

  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
    FrameLayout root = new FrameLayout(this);
    root.setBackgroundColor(getColor(R.color.page));
    web = new WebView(this);
    web.setBackgroundColor(getColor(R.color.page));
    web.setOverScrollMode(View.OVER_SCROLL_NEVER);
    root.addView(web, new FrameLayout.LayoutParams(-1, -1));
    setContentView(root);
    if (Build.VERSION.SDK_INT >= 35) { // من أندرويد 15 التطبيق بيرسم تحت الشريط العلوي، فمنترك مكانه ومكان الكيبورد
      root.setOnApplyWindowInsetsListener((v, i) -> {
        Insets b = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
        v.setPadding(b.left, b.top, b.right, b.bottom);
        return WindowInsets.CONSUMED;
      });
    }
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setSupportMultipleWindows(true);
    s.setJavaScriptCanOpenWindowsAutomatically(true);
    s.setTextZoom(100);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setUserAgentString(s.getUserAgentString() + " DaftariApp/" + BuildConfig.VERSION_NAME);
    web.addJavascriptInterface(new Bridge(), "DaftariApp");
    web.setWebViewClient(new Client());
    web.setWebChromeClient(new Chrome());
    if (state == null || web.restoreState(state) == null) web.loadUrl(HOME);
  }

  @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); if (web != null) web.saveState(out); }
  @Override protected void onPause() { super.onPause(); if (web != null) web.onPause(); CookieManager.getInstance().flush(); }
  @Override protected void onResume() { super.onResume(); if (web != null) web.onResume(); }
  @Override protected void onDestroy() { if (web != null) web.destroy(); super.onDestroy(); }

  // زر الرجوع: إذا في شاشة مفتوحة جوّا التطبيق بيسكّرها، وإلا بيطلع
  @Override public void onBackPressed() {
    if (web == null) return;
    if (!ours(Uri.parse(String.valueOf(web.getUrl())))) { moveTaskToBack(true); return; }
    web.evaluateJavascript("(function(){if(window.history.state&&window.history.state.daftari){window.history.back();return 1}return 0})()",
      r -> { if (!"1".equals(r)) moveTaskToBack(true); });
  }

  void outside(Uri u) {
    if (u == null || u.getScheme() == null) return;
    String k = u.getScheme();
    if (!Arrays.asList("https", "http", "tel", "mailto", "sms", "whatsapp").contains(k)) return;
    try { startActivity(new Intent(Intent.ACTION_VIEW, u).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
    catch (Exception e) { Toast.makeText(this, "ما في تطبيق بيفتح هالرابط", Toast.LENGTH_LONG).show(); }
  }

  class Client extends WebViewClient {
    @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
      if (ours(r.getUrl())) return false;
      if (r.isForMainFrame()) outside(r.getUrl());
      return true;
    }
    @Override public void onPageStarted(WebView v, String url, Bitmap i) { if (ours(Uri.parse(url))) v.evaluateJavascript(SHIM, null); }
    @Override public void onPageFinished(WebView v, String url) { if (ours(Uri.parse(url))) v.evaluateJavascript(SHIM, null); }
    // إذا التلفون سكّر شاشة الويب (ذاكرة قليلة مثلاً) منفتحها من جديد بدل ما يطلع التطبيق كله
    @Override public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) {
      if (v != web) { v.destroy(); return true; }
      ((android.view.ViewGroup) v.getParent()).removeView(v);
      v.destroy(); web = null;
      recreate();
      return true;
    }
    @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
      if (!r.isForMainFrame()) return;
      String page = "<!doctype html><html dir=rtl lang=ar><meta name=viewport content='width=device-width'><body style='margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:#F5F5FA;color:#0F172A;font-family:sans-serif;text-align:center'>"
        + "<div style='font-size:24px;font-weight:bold'>ما في نت</div><div style='color:#5B6478;line-height:1.7'>أول مرة بتفتح معلّم لازم يكون في نت.<br>بعدها بيشتغل حتى لو قطع.</div>"
        + "<a href='" + HOME + "' style='margin-top:10px;background:#F2B134;color:#1B1B3A;text-decoration:none;padding:15px 40px;border-radius:16px;font-size:17px;font-weight:bold'>جرّب كمان مرة</a></body></html>";
      v.loadDataWithBaseURL(HOME, page, "text/html", "utf-8", HOME);
    }
  }

  class Chrome extends WebChromeClient {
    @Override public boolean onCreateWindow(WebView v, boolean dialog, boolean gesture, Message msg) {
      WebView t = new WebView(MainActivity.this);
      t.setWebViewClient(new WebViewClient() {
        boolean sent;
        void take(Uri u) { if (sent || "about:blank".equals(String.valueOf(u))) return; sent = true; outside(u); t.post(t::destroy); }
        @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) { take(r.getUrl()); return true; }
        @Override public void onPageStarted(WebView w, String url, Bitmap i) { if (!"about:blank".equals(url)) { w.stopLoading(); take(Uri.parse(url)); } }
      });
      ((WebView.WebViewTransport) msg.obj).setWebView(t);
      msg.sendToTarget();
      return true;
    }
    @Override public void onPermissionRequest(PermissionRequest r) {
      boolean cam = ours(r.getOrigin().buildUpon().path("/daftari/").build()) && Arrays.asList(r.getResources()).contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE);
      if (!cam) { r.deny(); return; }
      if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) { r.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE}); return; }
      if (camAsk != null) camAsk.deny();
      camAsk = r;
      requestPermissions(new String[]{Manifest.permission.CAMERA}, CAM);
    }
    @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
      if (fileAsk != null) fileAsk.onReceiveValue(null);
      fileAsk = cb;
      try { startActivityForResult(p.createIntent(), FILE); return true; }
      catch (Exception e) { fileAsk = null; return false; }
    }
  }

  @Override public void onRequestPermissionsResult(int code, String[] p, int[] g) {
    if (code != CAM || camAsk == null) return;
    if (g.length > 0 && g[0] == PackageManager.PERMISSION_GRANTED) camAsk.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE}); else camAsk.deny();
    camAsk = null;
  }

  @Override protected void onActivityResult(int code, int res, Intent data) {
    super.onActivityResult(code, res, data);
    if (code != FILE || fileAsk == null) return;
    fileAsk.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data));
    fileAsk = null;
  }

  class Bridge {
    @JavascriptInterface public void print(String html) {
      runOnUiThread(() -> {
        printer = new WebView(MainActivity.this);
        printer.setWebViewClient(new WebViewClient() {
          boolean done;
          @Override public void onPageFinished(WebView w, String url) {
            if (done) return; done = true;
            ((PrintManager) getSystemService(PRINT_SERVICE)).print("معلّم", w.createPrintDocumentAdapter("معلّم"), new PrintAttributes.Builder().build());
          }
        });
        printer.loadDataWithBaseURL(HOME, html, "text/html", "utf-8", null);
      });
    }
    @JavascriptInterface public void failed() { say("ما زبط حفظ الملف، جرّب كمان مرة"); }
    @JavascriptInterface public void save(String name, String type, String data) {
      try {
        byte[] b = Base64.decode(data, Base64.DEFAULT);
        String n = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "-");
        if (Build.VERSION.SDK_INT >= 29) {
          ContentValues v = new ContentValues();
          v.put(MediaStore.MediaColumns.DISPLAY_NAME, n);
          v.put(MediaStore.MediaColumns.MIME_TYPE, type.split(";")[0]);
          v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
          Uri u = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
          try (OutputStream o = getContentResolver().openOutputStream(u)) { o.write(b); }
          say("انحفظ بالتنزيلات: " + n);
        } else {
          File f = new File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), n);
          try (OutputStream o = new FileOutputStream(f)) { o.write(b); }
          say("انحفظ: " + f.getPath());
        }
      } catch (Exception e) { failed(); }
    }
    void say(String t) { runOnUiThread(() -> Toast.makeText(MainActivity.this, t, Toast.LENGTH_LONG).show()); }
  }
}
