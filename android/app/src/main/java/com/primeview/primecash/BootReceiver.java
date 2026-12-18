package com.primeview.primecash;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** بعد إعادة تشغيل الجوال أو تحديث التطبيق: نعيد تشغيل خدمة الإشعارات إن كانت مفعّلة */
public class BootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context ctx, Intent intent) {
        String a = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(a) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) {
            try { LivePushService.start(ctx); } catch (Exception ignored) { }
        }
    }
}
