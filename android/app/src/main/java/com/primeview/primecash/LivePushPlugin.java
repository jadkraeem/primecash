package com.primeview.primecash;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * الجسر بين صفحة برايم كاش وخدمة الإشعارات: التشغيل والإيقاف، إذن الإشعارات، استثناء البطارية، ونقرة الإشعار.
 */
@CapacitorPlugin(name = "LivePush", permissions = { @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = "notifications") })
public class LivePushPlugin extends Plugin {

    @Override public void load() {
        LivePushService.channels(getContext());
        LivePushService.start(getContext());   // كان مفعّلاً من قبل: نتأكد أنه يعمل
        tap(getActivity().getIntent());
    }

    @Override protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        tap(intent);
    }

    /** نقرة على تنبيه: نخبر الصفحة بالشاشة المطلوبة */
    private void tap(Intent i) {
        if (i == null || !i.hasExtra("pv_path")) return;
        JSObject d = new JSObject();
        d.put("path", i.getStringExtra("pv_path"));
        d.put("cafe", i.getStringExtra("pv_cafe"));
        i.removeExtra("pv_path");
        notifyListeners("tap", d, true);
    }

    private boolean granted() {
        return NotificationManagerCompat.from(getContext()).areNotificationsEnabled();
    }

    private boolean exempt() {
        PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        return Build.VERSION.SDK_INT < 23 || pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
    }

    @PluginMethod public void status(PluginCall call) {
        JSObject r = new JSObject();
        r.put("granted", granted());
        r.put("running", getContext().getSharedPreferences(LivePushService.PREFS, Context.MODE_PRIVATE).getString("secret", null) != null);
        r.put("exempt", exempt());
        call.resolve(r);
    }

    @PluginMethod public void requestPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33 || getPermissionState("notifications") == PermissionState.GRANTED) { permDone(call); return; }
        requestPermissionForAlias("notifications", call, "permDone");
    }

    @PermissionCallback private void permDone(PluginCall call) {
        JSObject r = new JSObject();
        r.put("granted", granted());
        call.resolve(r);
    }

    @PluginMethod public void start(PluginCall call) {
        String url = call.getString("url"), key = call.getString("key"), secret = call.getString("secret");
        if (url == null || key == null || secret == null || !secret.matches("[A-Za-z0-9_-]{40,64}")) { call.reject("بيانات غير صالحة"); return; }
        android.content.SharedPreferences p = getContext().getSharedPreferences(LivePushService.PREFS, Context.MODE_PRIVATE);
        android.content.SharedPreferences.Editor e = p.edit().putString("url", url).putString("key", key);
        if (!secret.equals(p.getString("secret", null))) e.putLong("last", 0);
        e.putString("secret", secret).apply();
        LivePushService.start(getContext());
        call.resolve();
    }

    @PluginMethod public void stop(PluginCall call) {
        getContext().getSharedPreferences(LivePushService.PREFS, Context.MODE_PRIVATE).edit().remove("secret").apply();
        getContext().stopService(new Intent(getContext(), LivePushService.class));
        call.resolve();
    }

    /** طلب استثناء من توفير البطارية (نافذة النظام نفسها) كي لا يُقطع الاتصال */
    @SuppressLint("BatteryLife")
    @PluginMethod public void batteryExempt(PluginCall call) {
        if (!exempt()) {
            try {
                Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getContext().getPackageName()));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(i);
            } catch (Exception ignored) { }
        }
        JSObject r = new JSObject();
        r.put("exempt", exempt());
        call.resolve(r);
    }
}
