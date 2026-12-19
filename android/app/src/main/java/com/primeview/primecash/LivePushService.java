package com.primeview.primecash;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.net.ConnectivityManager;
import android.net.Network;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import java.util.concurrent.TimeUnit;
import okhttp3.Call;
import okhttp3.Callback;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * إشعارات برايم كاش دون Google: خدمة تبقى متصلة بقناة سرية خاصة بهذا الجهاز على خادمنا (Supabase Realtime)،
 * وتعرض كل تنبيه يصل فوراً. وعند عودة الاتصال تسحب ما فاتها من «الصندوق» (push_inbox_fetch) فلا يضيع شيء.
 * يظهر إشعار ثابت صغير «برايم كاش متصل» لأن أندرويد يشترط ذلك لأي خدمة تعمل في الخلفية.
 */
public class LivePushService extends Service {
    static final String PREFS = "live_push";
    static final String CH_ALERTS = "alerts";
    static final String CH_LIVE = "live";
    private static final int ONGOING_ID = 1;
    private static final MediaType JSON_TYPE = MediaType.get("application/json; charset=utf-8");

    private final Handler handler = new Handler(Looper.getMainLooper());
    private OkHttpClient http;
    private WebSocket socket;
    private PowerManager.WakeLock wake;
    private ConnectivityManager.NetworkCallback netCallback;
    private String url, key, secret;
    private int ref = 1;
    private long backoff = 2000;
    private boolean stopped = false;

    private final Runnable heartbeat = new Runnable() {
        @Override public void run() {
            WebSocket s = socket;
            if (s != null) s.send(msg("phoenix", "heartbeat", new JSONObject()));
            handler.postDelayed(this, 25000);
        }
    };
    private final Runnable reconnect = this::connect;

    /** تشغيل الخدمة (من التطبيق أو بعد إعادة تشغيل الجوال) إن كان الجهاز مسجّلاً */
    static void start(Context ctx) {
        if (ctx.getSharedPreferences(PREFS, MODE_PRIVATE).getString("secret", null) == null) return;
        Intent i = new Intent(ctx, LivePushService.class);
        if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i); else ctx.startService(i);
    }

    static void channels(Context ctx) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        NotificationChannel a = new NotificationChannel(CH_ALERTS, "التنبيهات", NotificationManager.IMPORTANCE_HIGH);
        a.setDescription("الطلبات والنداءات والموافقات والتقارير");
        a.enableVibration(true);
        a.enableLights(true);
        a.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(a);
        NotificationChannel l = new NotificationChannel(CH_LIVE, "الاتصال الدائم", NotificationManager.IMPORTANCE_MIN);
        l.setDescription("يُبقي برايم كاش متصلاً لتصلك التنبيهات فوراً");
        l.setShowBadge(false);
        nm.createNotificationChannel(l);
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public void onCreate() {
        super.onCreate();
        channels(this);
        http = new OkHttpClient.Builder().pingInterval(20, TimeUnit.SECONDS).connectTimeout(15, TimeUnit.SECONDS).build();
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "primecash:live");
        wake.setReferenceCounted(false);
        // عودة الإنترنت: نتصل فوراً دون انتظار
        ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        netCallback = new ConnectivityManager.NetworkCallback() {
            @Override public void onAvailable(Network n) { handler.post(() -> { if (socket == null && !stopped) { handler.removeCallbacks(reconnect); backoff = 2000; connect(); } }); }
        };
        try { cm.registerDefaultNetworkCallback(netCallback); } catch (Exception ignored) { }
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification ongoing = new NotificationCompat.Builder(this, CH_LIVE)
            .setSmallIcon(R.drawable.ic_stat_notify)
            .setContentTitle("برايم كاش متصل")
            .setContentText("تصلك التنبيهات فوراً حتى والتطبيق مغلق")
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setOngoing(true)
            .setContentIntent(pi)
            .build();
        int type = Build.VERSION.SDK_INT >= 34 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING : 0;
        ServiceCompat.startForeground(this, ONGOING_ID, ongoing, type);

        SharedPreferences p = getSharedPreferences(PREFS, MODE_PRIVATE);
        String s = p.getString("secret", null);
        if (s == null) { stopSelf(); return START_NOT_STICKY; }
        boolean changed = !s.equals(secret);
        url = p.getString("url", ""); key = p.getString("key", ""); secret = s;
        if (changed || socket == null) { close(); connect(); }
        return START_STICKY;
    }

    @Override public void onDestroy() {
        stopped = true;
        close();
        handler.removeCallbacksAndMessages(null);
        try { ((ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).unregisterNetworkCallback(netCallback); } catch (Exception ignored) { }
        if (wake.isHeld()) wake.release();
        super.onDestroy();
    }

    private void close() {
        handler.removeCallbacks(heartbeat);
        handler.removeCallbacks(reconnect);
        if (socket != null) { socket.close(1000, null); socket = null; }
    }

    private String msg(String topic, String event, JSONObject payload) {
        try {
            JSONObject o = new JSONObject();
            o.put("topic", topic); o.put("event", event); o.put("payload", payload); o.put("ref", String.valueOf(ref++));
            return o.toString();
        } catch (Exception e) { return "{}"; }
    }

    private void connect() {
        if (stopped || secret == null || url.isEmpty()) return;
        // المعالج يبقى مستيقظاً ما دام الاتصال قائماً، كي لا يتأخر التنبيه حين تنطفئ الشاشة
        if (!wake.isHeld()) wake.acquire();
        String ws = url.replaceFirst("^http", "ws") + "/realtime/v1/websocket?apikey=" + key + "&vsn=1.0.0";
        final String topic = "realtime:pvl-" + secret;
        socket = http.newWebSocket(new Request.Builder().url(ws).build(), new WebSocketListener() {
            @Override public void onOpen(WebSocket w, Response r) {
                try {
                    JSONObject cfg = new JSONObject().put("config", new JSONObject()
                        .put("broadcast", new JSONObject().put("self", false)).put("private", false));
                    w.send(msg(topic, "phx_join", cfg));
                } catch (Exception ignored) { }
                handler.post(() -> { backoff = 2000; handler.removeCallbacks(heartbeat); handler.postDelayed(heartbeat, 25000); });
                fetchMissed();
            }
            @Override public void onMessage(WebSocket w, String text) {
                try {
                    JSONObject m = new JSONObject(text);
                    if ("broadcast".equals(m.optString("event"))) {
                        JSONObject inner = m.optJSONObject("payload");
                        if (inner != null && inner.optJSONObject("payload") != null) show(inner.optJSONObject("payload"));
                    }
                } catch (Exception ignored) { }
            }
            @Override public void onClosed(WebSocket w, int code, String reason) { lost(w); }
            @Override public void onFailure(WebSocket w, Throwable t, Response r) { lost(w); }
        });
    }

    /** انقطع الاتصال: نعيد المحاولة بفواصل تزيد حتى دقيقة */
    private void lost(WebSocket w) {
        handler.post(() -> {
            if (w != socket) return;
            socket = null;
            handler.removeCallbacks(heartbeat);
            if (stopped) return;
            handler.removeCallbacks(reconnect);
            handler.postDelayed(reconnect, backoff);
            backoff = Math.min(backoff * 2, 60000);
        });
    }

    /** ما وصل والجوال بلا اتصال (محفوظ يوماً على الخادم) */
    private void fetchMissed() {
        try {
            long after = getSharedPreferences(PREFS, MODE_PRIVATE).getLong("last", 0);
            JSONObject body = new JSONObject().put("p_secret", secret).put("p_after", after);
            Request req = new Request.Builder().url(url + "/rest/v1/rpc/push_inbox_fetch")
                .header("apikey", key).post(RequestBody.create(body.toString(), JSON_TYPE)).build();
            http.newCall(req).enqueue(new Callback() {
                @Override public void onFailure(Call c, java.io.IOException e) { }
                @Override public void onResponse(Call c, Response r) {
                    try (Response res = r) {
                        if (!res.isSuccessful() || res.body() == null) return;
                        JSONArray list = new JSONArray(res.body().string());
                        for (int i = 0; i < list.length(); i++) show(list.getJSONObject(i));
                    } catch (Exception ignored) { }
                }
            });
        } catch (Exception ignored) { }
    }

    /** عرض التنبيه (مرة واحدة لكل رسالة، حسب رقمها في الصندوق) */
    private synchronized void show(JSONObject m) {
        SharedPreferences p = getSharedPreferences(PREFS, MODE_PRIVATE);
        long iid = m.optLong("iid", 0);
        if (iid > 0 && iid <= p.getLong("last", 0)) return;
        if (iid > 0) p.edit().putLong("last", iid).apply();

        Intent open = new Intent(this, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP)
            .putExtra("pv_path", m.optString("path", ""))
            .putExtra("pv_cafe", m.optString("cafe", ""));
        int id = iid > 0 ? (int) (iid % 1000000) + 10 : (int) (System.currentTimeMillis() % 1000000) + 10;
        PendingIntent pi = PendingIntent.getActivity(this, id, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new NotificationCompat.Builder(this, CH_ALERTS)
            .setSmallIcon(R.drawable.ic_stat_notify)
            .setColor(0xFF0E9F6E)
            .setContentTitle(m.optString("title", "برايم كاش"))
            .setContentText(m.optString("body", ""))
            .setStyle(new NotificationCompat.BigTextStyle().bigText(m.optString("body", "")))
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build();
        // التذكير المتكرر بالشيء نفسه يستبدل إشعاره السابق ويصدر صوتاً من جديد، فلا تتراكم الإشعارات
        String tag = m.optString("tag", "");
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        try { if (tag.isEmpty()) nm.notify(id, n); else nm.notify(tag, 1, n); } catch (SecurityException ignored) { }
    }
}
