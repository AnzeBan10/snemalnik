package si.snemalnik;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

/** Storitev v ospredju, ki drži dovoljenje za zajem zvoka drugih aplikacij (AudioPlaybackCapture). Obvestilo kaže, da zajem teče. */
public class ScreenService extends Service {
    private static final String CH = "zvok_zaslona";
    static volatile MediaProjection projection;
    static volatile boolean running;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            stopSelf();
            return START_NOT_STICKY;
        }
        try {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (Build.VERSION.SDK_INT >= 26 && nm != null) {
                nm.createNotificationChannel(new NotificationChannel(CH, "Zvok zaslona", NotificationManager.IMPORTANCE_LOW));
            }
            Intent open = new Intent(this, MainActivity.class);
            open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent pi = PendingIntent.getActivity(this, 1, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            Notification n = new Notification.Builder(this, CH)
                    .setSmallIcon(R.drawable.ic_stat_mic)
                    .setContentTitle("SnemalniZapiski")
                    .setContentText("Snemam zvok zaslona …")
                    .setContentIntent(pi)
                    .setOngoing(true)
                    .build();
            int type = ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION;
            if (Build.VERSION.SDK_INT >= 30 && intent.getIntExtra("mic", 0) == 1) {
                type |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE;
            }
            startForeground(2, n, type);
            running = true;
            int code = intent.getIntExtra("code", 0);
            Intent data = intent.getParcelableExtra("data");
            MediaProjectionManager mpm = (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
            MediaProjection mp = mpm.getMediaProjection(code, data);
            if (mp == null) throw new IllegalStateException("zajem ni na voljo");
            mp.registerCallback(new MediaProjection.Callback() {
                @Override
                public void onStop() {
                    projection = null;
                    Bridge.screenLost();
                    stopSelf();
                }
            }, new Handler(Looper.getMainLooper()));
            projection = mp;
            Bridge.screenPrep("ok");
        } catch (Throwable e) {
            Bridge.screenPrep("err:" + e.getMessage());
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        running = false;
        MediaProjection mp = projection;
        projection = null;
        if (mp != null) {
            try {
                mp.stop();
            } catch (Throwable e) {
                // ignoriraj
            }
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    /** Ustavi storitev, če teče. */
    static void stop(Context c) {
        if (!running && projection == null) return;
        try {
            c.stopService(new Intent(c, ScreenService.class));
        } catch (Throwable e) {
            // ignoriraj
        }
    }
}
