package si.snemalnik;

import android.app.Activity;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;

import java.io.OutputStream;

/** Most med spletno stranjo in Androidom: izvoz WAV v mapo Prenosi in ohranjanje zaslona prižganega. */
public class Bridge {
    private final Activity act;
    private OutputStream out;
    private Uri uri;

    Bridge(Activity a) {
        act = a;
    }

    @JavascriptInterface
    public boolean saveBegin(String name, String mime) {
        try {
            saveAbort();
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
            v.put(MediaStore.MediaColumns.IS_PENDING, 1);
            uri = act.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (uri == null) return false;
            out = act.getContentResolver().openOutputStream(uri);
            return out != null;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean saveChunk(String base64) {
        try {
            out.write(Base64.decode(base64, Base64.DEFAULT));
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean saveEnd() {
        try {
            out.close();
            out = null;
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.IS_PENDING, 0);
            act.getContentResolver().update(uri, v, null, null);
            uri = null;
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public void saveAbort() {
        try {
            if (out != null) out.close();
        } catch (Exception e) {
            // ignoriraj
        }
        out = null;
        try {
            if (uri != null) act.getContentResolver().delete(uri, null, null);
        } catch (Exception e) {
            // ignoriraj
        }
        uri = null;
    }

    @JavascriptInterface
    public void keepAwake(final boolean on) {
        act.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (on) {
                    act.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    act.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            }
        });
    }
}
