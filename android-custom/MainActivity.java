package kr.site.jghouse;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;

/** 다른 앱에서 "공유"한 매물 글, 링크, 사진을 받아 화면의 붙여넣기 칸으로 넘긴다. */
public class MainActivity extends BridgeActivity {
    private volatile String pending = null;
    private volatile boolean pageLoaded = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        bridge.addWebViewListener(new WebViewListener() {
            @Override
            public void onPageLoaded(WebView webView) {
                pageLoaded = true;
                flush();
            }
        });
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (bridge == null || bridge.getWebView() == null) { leave(this); return; }
                bridge.getWebView().evaluateJavascript("(window.__onBack&&window.__onBack())?'1':'0'", (v) -> {
                    if (v == null || !v.contains("1")) leave(this);
                });
            }
        });
        if (savedInstanceState == null) handleIntent(getIntent());
    }

    private void leave(OnBackPressedCallback cb) {
        cb.setEnabled(false);
        getOnBackPressedDispatcher().onBackPressed();
        cb.setEnabled(true);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIntent(intent);
    }

    @SuppressWarnings("deprecation")
    private void handleIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        final ArrayList<Uri> uris = new ArrayList<>();
        if (Intent.ACTION_SEND.equals(action)) {
            Uri u = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (u != null) uris.add(u);
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            ArrayList<Uri> list = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (list != null) uris.addAll(list);
        } else {
            return;
        }
        CharSequence body = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        String t = body == null ? "" : body.toString();
        if (subject != null && !t.contains(subject)) t = subject + "\n" + t;
        final String text = t.length() > 30000 ? t.substring(0, 30000) : t;
        if (text.trim().isEmpty() && uris.isEmpty()) return;
        new Thread(() -> {
            JSONArray files = new JSONArray();
            File dir = new File(getCacheDir(), "shared");
            File[] old = dir.listFiles();
            if (old != null) for (File f : old) f.delete();
            dir.mkdirs();
            long stamp = System.currentTimeMillis();
            for (int i = 0; i < uris.size() && i < 6; i++) {
                Uri u = uris.get(i);
                // 다른 앱이 건넨 content 주소만 받는다(앱 내부 파일 경로는 거절).
                if (!"content".equals(u.getScheme())) continue;
                File out = new File(dir, stamp + "_" + i);
                try (InputStream in = getContentResolver().openInputStream(u);
                     OutputStream os = new FileOutputStream(out)) {
                    if (in == null) continue;
                    byte[] buf = new byte[1 << 16];
                    int r;
                    while ((r = in.read(buf)) > 0) os.write(buf, 0, r);
                    files.put(out.getAbsolutePath());
                } catch (Exception ignored) { }
            }
            try {
                JSONObject o = new JSONObject();
                o.put("text", text);
                o.put("files", files);
                pending = o.toString();
            } catch (Exception ignored) { }
            runOnUiThread(this::flush);
        }).start();
    }

    private void flush() {
        if (!pageLoaded || pending == null || bridge == null || bridge.getWebView() == null) return;
        String p = pending;
        pending = null;
        bridge.getWebView().evaluateJavascript("(" + RECEIVE + ")(" + JSONObject.quote(p) + ")", null);
    }

    private static final String RECEIVE =
        "async function(j){const o=JSON.parse(j),fs=[];" +
        "for(const p of o.files)try{const b=await(await fetch(Capacitor.convertFileSrc(p))).blob();" +
        "const m=await createImageBitmap(b),c=document.createElement('canvas');c.width=m.width;c.height=m.height;c.getContext('2d').drawImage(m,0,0);" +
        "const q=await new Promise(z=>c.toBlob(z,'image/jpeg',.9));fs.push(new File([q],'photo.jpg',{type:'image/jpeg'}))}catch(e){}" +
        "window.__share(o.text,fs)}";
}
