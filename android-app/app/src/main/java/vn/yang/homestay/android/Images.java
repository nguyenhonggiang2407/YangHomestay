package vn.yang.homestay.android;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Handler;
import android.os.Looper;
import android.util.LruCache;
import android.widget.ImageView;
import java.lang.ref.WeakReference;
import java.net.HttpURLConnection;
import java.net.URI;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Two bounded image workers; no session cookies or API credentials are sent. */
public final class Images {
    private final ExecutorService workers = Executors.newFixedThreadPool(2);
    private final Handler main = new Handler(Looper.getMainLooper());
    private final LruCache<String,Bitmap> cache = new LruCache<>(12 * 1024 * 1024) {
        @Override protected int sizeOf(String key, Bitmap value) { return value.getByteCount(); }
    };
    private volatile boolean closed;
    public void load(ImageView view, URI uri) {
        String key = uri.toString(); view.setTag(key);
        Bitmap cached = cache.get(key);
        if (cached != null) { view.setImageBitmap(cached); return; }
        WeakReference<ImageView> target = new WeakReference<>(view);
        workers.execute(() -> {
            HttpURLConnection c = null;
            try {
                c = (HttpURLConnection)uri.toURL().openConnection();
                c.setConnectTimeout(7000); c.setReadTimeout(12000); c.setInstanceFollowRedirects(false);
                if (c.getResponseCode() != 200) return;
                byte[] bytes;
                try (var in = c.getInputStream()) { bytes = ApiClient.readLimited(in,5_000_000); }
                BitmapFactory.Options options = new BitmapFactory.Options(); options.inJustDecodeBounds = true;
                BitmapFactory.decodeByteArray(bytes,0,bytes.length,options);
                options.inSampleSize = 1;
                while (options.outWidth / options.inSampleSize > 1200 || options.outHeight / options.inSampleSize > 1200) options.inSampleSize *= 2;
                options.inJustDecodeBounds = false;
                Bitmap bitmap = BitmapFactory.decodeByteArray(bytes,0,bytes.length,options);
                if (bitmap == null || closed) return;
                cache.put(key,bitmap);
                main.post(() -> { ImageView current = target.get(); if (!closed && current != null && key.equals(current.getTag())) current.setImageBitmap(bitmap); });
            } catch (Exception ignored) { /* Placeholder remains; never substitute a made-up room photo. */ }
            finally { if (c != null) c.disconnect(); }
        });
    }
    public void close() { closed = true; workers.shutdownNow(); main.removeCallbacksAndMessages(null); cache.evictAll(); }
}
