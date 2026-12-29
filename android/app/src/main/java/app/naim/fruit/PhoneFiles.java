package app.naim.fruit;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.WebView;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Files the page makes itself (a CV as PDF, an Excel sheet, a report). A WebView cannot download those, so Download did
 * nothing in the app (found 22 Dec 2026). The page hands the file over in parts (window.naimAndroid.file) and says what
 * to do with it: save it to Downloads, open it in the phone's own viewer, or share it (WhatsApp, email, Drive).
 * window.naimAndroid.print() prints the page. Nothing is asked for: no storage permission is needed.
 */
final class PhoneFiles {
    private PhoneFiles() {
    }

    /** One part: {id, name, mime, action: save|open|share, data: base64, first, last}. Returns "" until the last part. */
    static String part(Activity a, JSONObject m) {
        try {
            File dir = new File(a.getCacheDir(), "files/" + m.optString("id").replaceAll("[^A-Za-z0-9-]", ""));
            if (m.optBoolean("first")) { clean(new File(a.getCacheDir(), "files")); if (!dir.mkdirs() && !dir.isDirectory()) return "failed"; }
            String name = m.optString("name", "file").replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", " ").trim();
            if (name.isEmpty()) name = "file";
            File f = new File(dir, name);
            try (FileOutputStream out = new FileOutputStream(f, !m.optBoolean("first"))) {
                out.write(Base64.decode(m.optString("data"), Base64.DEFAULT));
            }
            if (!m.optBoolean("last")) return "";
            String mime = m.optString("mime", "application/octet-stream");
            String action = m.optString("action", "save");
            if ("share".equals(action)) return share(a, f, mime);
            if ("open".equals(action)) return open(a, f, mime) ? "opened" : save(a, f, name, mime);
            return save(a, f, name, mime);
        } catch (Exception e) {
            return "failed";
        }
    }

    private static Uri uri(Activity a, File f) {
        return FileProvider.getUriForFile(a, a.getPackageName() + ".files", f);
    }

    private static boolean open(Activity a, File f, String mime) {
        try {
            a.startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(uri(a, f), mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
            return true;
        } catch (ActivityNotFoundException e) {
            return false;       // no app on this phone opens this kind: it is saved instead
        }
    }

    private static String share(Activity a, File f, String mime) {
        Uri u = uri(a, f);
        Intent send = new Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        send.setClipData(android.content.ClipData.newRawUri(f.getName(), u));
        a.startActivity(Intent.createChooser(send, f.getName()));
        return "shared";
    }

    private static String save(Activity a, File f, String name, String mime) throws Exception {
        if (Build.VERSION.SDK_INT < 29) return share(a, f, mime);     // older phones: pick where it goes
        ContentValues v = new ContentValues();
        v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
        v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
        Uri to = a.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
        if (to == null) return "failed";
        try (InputStream in = new FileInputStream(f); OutputStream out = a.getContentResolver().openOutputStream(to)) {
            byte[] b = new byte[65536];
            for (int n = in.read(b); n > 0; n = in.read(b)) out.write(b, 0, n);
        }
        Toast.makeText(a, a.getString(R.string.file_saved, name), Toast.LENGTH_LONG).show();
        return "saved";
    }

    static void print(Activity a, WebView w, String title) {
        PrintManager pm = (PrintManager) a.getSystemService(Activity.PRINT_SERVICE);
        String name = title.isEmpty() ? a.getString(R.string.app_name) : title;
        if (pm != null && w != null) {
            pm.print(name, w.createPrintDocumentAdapter(name), new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
        }
    }

    /** Copies handed over more than an hour ago are gone: whoever opened or received them has them by now. */
    private static void clean(File dir) {
        File[] old = dir.listFiles();
        if (old == null) return;
        for (File d : old) {
            if (System.currentTimeMillis() - d.lastModified() < 3600000) continue;
            File[] in = d.listFiles();
            if (in != null) for (File f : in) f.delete();
            d.delete();
        }
    }
}
