package it.fitlog.app;

import android.app.*;
import android.content.*;
import android.location.*;
import android.os.*;
import org.json.*;
import java.util.UUID;

public class GpsService extends Service implements LocationListener {
    static boolean alive;
    private static final String CHANNEL = "cardio";
    private LocationManager manager;
    private PowerManager.WakeLock wakeLock;
    private Location previous;
    private JSONObject session;
    private long started;
    private double splitSeconds;
    private final java.util.ArrayDeque<Location> peakSamples = new java.util.ArrayDeque<>();
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable tick = new Runnable() {
        public void run() {
            if (session != null) {
                if (previous != null && SystemClock.elapsedRealtimeNanos() - previous.getElapsedRealtimeNanos() > 20_000_000_000L) {
                    previous = null; put("partial", true); put("signal", "Segnale GPS perso"); put("speed", 0);
                }
                store(); updateNotice(); handler.postDelayed(this, 1000);
            }
        }
    };

    static android.content.SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("cardio", MODE_PRIVATE);
    }
    static JSONObject read(Context context) {
        try { return new JSONObject(prefs(context).getString("session", "{}")); }
        catch (JSONException e) { return new JSONObject(); }
    }
    private void put(String key, Object value) {
        try { session.put(key, value); } catch (JSONException e) { throw new IllegalStateException(e); }
    }
    private double seconds() {
        return session.optDouble("accumulated", 0) + (started == 0 ? 0 : (SystemClock.elapsedRealtime() - started) / 1000.0);
    }
    private void store() {
        put("seconds", seconds());
        prefs(this).edit().putString("session", session.toString()).apply();
    }
    @Override public void onCreate() {
        super.onCreate();
        alive = true;
        manager = (LocationManager) getSystemService(LOCATION_SERVICE);
        wakeLock = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "FitLog:Cardio");
        wakeLock.setReferenceCounted(false);
        getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel(CHANNEL, "Cardio GPS", NotificationManager.IMPORTANCE_LOW));
        session = read(this);
        if ("running".equals(session.optString("status"))) {
            put("accumulated", session.optDouble("seconds", 0));
            put("status", "paused"); put("partial", true); put("signal", "Tracciamento interrotto"); store();
        }
        splitSeconds = session.optDouble("splitSeconds", 0);
    }
    private Notification notice() {
        Intent launch = new Intent(this, MainActivity.class);
        PendingIntent open = PendingIntent.getActivity(this, 1, launch, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Builder(this, CHANNEL).setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentTitle("FitLog · " + session.optString("activity", "Cardio"))
            .setContentText(String.format(java.util.Locale.ITALY, "%.2f km · %s", session.optDouble("meters", 0) / 1000, session.optString("signal", "GPS")))
            .setContentIntent(open).setOngoing(true).setOnlyAlertOnce(true).build();
    }
    private void updateNotice() { getSystemService(NotificationManager.class).notify(100, notice()); }
    private void listen() {
        previous = null;
        peakSamples.clear();
        if (!wakeLock.isHeld()) wakeLock.acquire();
        try {
            manager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000, 0, this);
            if (!manager.isProviderEnabled(LocationManager.GPS_PROVIDER)) put("signal", "Attiva il GPS nelle impostazioni Android");
        } catch (SecurityException | IllegalArgumentException e) { put("signal", "GPS non disponibile"); put("partial", true); }
    }
    private void pause() {
        peakSamples.clear();
        put("accumulated", seconds()); started = 0;
        manager.removeUpdates(this); previous = null;
        if (wakeLock.isHeld()) wakeLock.release();
        put("status", "paused"); put("signal", "In pausa"); store();
    }
    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? "recover" : intent.getAction();
        String status = session.optString("status");
        if ("start".equals(action) && (status.isEmpty() || "idle".equals(status))) {
            session = new JSONObject(); splitSeconds = 0;
            put("id", UUID.randomUUID().toString()); put("activity", intent.getStringExtra("activity"));
            put("categoryId", intent.getStringExtra("categoryId"));
            put("date", intent.getStringExtra("date")); put("meters", 0); put("seconds", 0); put("accumulated", 0);
            put("splits", new JSONArray()); put("splitSeconds", 0); put("partial", false);
            put("status", "running"); put("signal", "In attesa del GPS"); started = SystemClock.elapsedRealtime();
            startForeground(100, notice()); listen(); store(); handler.removeCallbacks(tick); handler.post(tick);
        } else if ("resume".equals(action) && "paused".equals(status)) {
            put("status", "running"); put("signal", "In attesa del GPS"); started = SystemClock.elapsedRealtime();
            startForeground(100, notice()); listen(); store(); handler.removeCallbacks(tick); handler.post(tick);
        } else if ("pause".equals(action) && "running".equals(status)) { pause(); updateNotice(); }
        else if ("finish".equals(action) && ("running".equals(status) || "paused".equals(status))) {
            pause(); put("status", "finished"); put("signal", "Terminato"); store(); stopForeground(STOP_FOREGROUND_REMOVE); stopSelf();
        } else if ("clear".equals(action)) {
            manager.removeUpdates(this); handler.removeCallbacks(tick); session = null;
            prefs(this).edit().remove("session").commit(); stopForeground(STOP_FOREGROUND_REMOVE); stopSelf();
        } else if ("recover".equals(action)) { stopSelf(); }
        return START_NOT_STICKY;
    }
    @Override public void onLocationChanged(Location location) {
        if (session == null || !"running".equals(session.optString("status"))) return;
        if (!location.hasAccuracy() || location.getAccuracy() > 25 || (SystemClock.elapsedRealtimeNanos() - location.getElapsedRealtimeNanos()) > 10_000_000_000L) {
            put("signal", "Segnale GPS debole"); put("partial", true); previous = null; peakSamples.clear(); store(); return;
        }
        put("signal", "GPS attivo");
        put("speed", location.hasSpeed() ? Math.max(0, location.getSpeed() * 3.6) : 0);
        if (previous != null) {
            double interval = (location.getElapsedRealtimeNanos() - previous.getElapsedRealtimeNanos()) / 1e9;
            double delta = previous.distanceTo(location);
            if (interval <= 0) return;
            if (interval > 20 || delta / interval > 25) { put("partial", true); peakSamples.clear(); }
            else if (delta >= Math.max(3, (previous.getAccuracy() + location.getAccuracy()) / 4)) {
                double before = session.optDouble("meters", 0), after = before + delta;
                JSONArray splits = session.optJSONArray("splits"); double current = seconds();
                while ((splits.length() + 1) * 1000.0 <= after) {
                    double boundary = (splits.length() + 1) * 1000;
                    double crossing = Math.max(splitSeconds, current - interval * (after - boundary) / delta);
                    splits.put(Double.valueOf(crossing - splitSeconds)); splitSeconds = crossing;
                }
                put("meters", after); put("splitSeconds", splitSeconds);
            } else { recordPeak(location); store(); return; }
        }
        recordPeak(location);
        previous = location; store();
    }
    private void recordPeak(Location location) {
        long time = location.getElapsedRealtimeNanos();
        if (!location.hasSpeed() || (location.hasSpeedAccuracy() && location.getSpeedAccuracyMetersPerSecond() > 2)
            || location.getSpeed() > 25 || (peakSamples.peekLast() != null
            && time - peakSamples.peekLast().getElapsedRealtimeNanos() > 2_500_000_000L)) {
            peakSamples.clear();
            return;
        }
        peakSamples.addLast(location);
        while (time - peakSamples.getFirst().getElapsedRealtimeNanos() > 5_000_000_000L) peakSamples.removeFirst();
        if (time - peakSamples.getFirst().getElapsedRealtimeNanos() < 3_000_000_000L) return;
        double minimum = location.getSpeed();
        for (Location sample : peakSamples) minimum = Math.min(minimum, sample.getSpeed());
        double peak = minimum * 3.6;
        if (peak > session.optDouble("peakSpeed", 0)) put("peakSpeed", peak);
    }
    @Override public void onProviderDisabled(String provider) { previous = null; peakSamples.clear(); if (session != null) { put("partial", true); put("signal", "GPS disattivato"); store(); } }
    @Override public void onProviderEnabled(String provider) { previous = null; }
    @Override public void onStatusChanged(String p, int s, Bundle e) {}
    @Override public IBinder onBind(Intent intent) { return null; }
    @Override public void onDestroy() { alive = false; handler.removeCallbacks(tick); manager.removeUpdates(this); if (wakeLock.isHeld()) wakeLock.release(); super.onDestroy(); }
}
