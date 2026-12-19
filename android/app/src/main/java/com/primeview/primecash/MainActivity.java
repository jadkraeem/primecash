package com.primeview.primecash;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(LivePushPlugin.class);   // إشعارات دون Google (الاتصال الدائم)
        registerPlugin(DoorPlugin.class);       // البصمة وإغلاق التطبيق عند انتهاء الدوام
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
