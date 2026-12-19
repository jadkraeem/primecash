package com.primeview.primecash;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;

/**
 * باب العمال: الدخول بالبصمة وإغلاق التطبيق عند انتهاء الدوام.
 * المفتاح الخاص داخل شريحة الجوال (Keystore) ولا يخرج منها، ولا يوقّع إلا بعد البصمة. إضافة بصمة جديدة للجوال تُلغيه.
 */
@CapacitorPlugin(name = "Door")
public class DoorPlugin extends Plugin {

    private static final String STORE = "AndroidKeyStore", PREFIX = "door-";
    private static final int STRONG = BiometricManager.Authenticators.BIOMETRIC_STRONG;

    @PluginMethod public void available(PluginCall call) {
        JSObject r = new JSObject();
        r.put("ok", BiometricManager.from(getContext()).canAuthenticate(STRONG) == BiometricManager.BIOMETRIC_SUCCESS);
        call.resolve(r);
    }

    /** ينشئ مفتاحاً جديداً ويوقّع به التحدي بعد البصمة */
    @PluginMethod public void enroll(PluginCall call) {
        String challenge = call.getString("challenge");
        if (challenge == null) { call.reject("بيانات غير صالحة"); return; }
        byte[] b = new byte[18];
        new SecureRandom().nextBytes(b);
        String key = Base64.encodeToString(b, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
        try {
            KeyPairGenerator g = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, STORE);
            g.initialize(new KeyGenParameterSpec.Builder(PREFIX + key, KeyProperties.PURPOSE_SIGN)
                .setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1"))
                .setDigests(KeyProperties.DIGEST_SHA256)
                .setUserAuthenticationRequired(true)
                .setInvalidatedByBiometricEnrollment(true)
                .build());
            byte[] pub = g.generateKeyPair().getPublic().getEncoded();
            ask(call, key, challenge, Base64.encodeToString(pub, Base64.NO_WRAP));
        } catch (Exception e) {
            drop(key);
            call.reject("تعذّر تجهيز البصمة على هذا الجوال.");
        }
    }

    @PluginMethod public void sign(PluginCall call) {
        String key = call.getString("key"), challenge = call.getString("challenge");
        if (key == null || challenge == null) { call.reject("بيانات غير صالحة"); return; }
        try {
            ask(call, key, challenge, null);
        } catch (KeyPermanentlyInvalidatedException e) {
            drop(key);
            call.reject("تغيّرت بصمات هذا الجوال. ادخل بالرمز السري ثم فعّل البصمة من جديد.");
        } catch (Exception e) {
            call.reject("البصمة غير مفعّلة على هذا الجوال. ادخل بالرمز السري ثم فعّلها من جديد.");
        }
    }

    /** إغلاق التطبيق وإزالته من قائمة التطبيقات المفتوحة (خدمة الإشعارات تبقى) */
    @PluginMethod public void close(PluginCall call) {
        call.resolve();
        getActivity().runOnUiThread(() -> getActivity().finishAndRemoveTask());
    }

    private void drop(String key) {
        try { KeyStore ks = KeyStore.getInstance(STORE); ks.load(null); ks.deleteEntry(PREFIX + key); } catch (Exception ignored) { }
    }

    private void ask(PluginCall call, String key, String challenge, String pub) throws Exception {
        KeyStore ks = KeyStore.getInstance(STORE);
        ks.load(null);
        PrivateKey pk = (PrivateKey) ks.getKey(PREFIX + key, null);
        if (pk == null) throw new IllegalStateException("key");
        Signature s = Signature.getInstance("SHA256withECDSA");
        s.initSign(pk);
        BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
            .setTitle("برايم كاش").setSubtitle(pub == null ? "الدخول بالبصمة" : "تأكيد تفعيل البصمة")
            .setNegativeButtonText("إلغاء").setAllowedAuthenticators(STRONG).setConfirmationRequired(false).build();
        getActivity().runOnUiThread(() -> new BiometricPrompt(getActivity(), ContextCompat.getMainExecutor(getContext()), new BiometricPrompt.AuthenticationCallback() {
            @Override public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                try {
                    Signature ok = result.getCryptoObject().getSignature();
                    ok.update(challenge.getBytes(StandardCharsets.UTF_8));
                    JSObject r = new JSObject();
                    r.put("key", key);
                    if (pub != null) r.put("pub", pub);
                    r.put("sig", Base64.encodeToString(ok.sign(), Base64.NO_WRAP));
                    call.resolve(r);
                } catch (Exception e) { call.reject("تعذّرت قراءة البصمة. حاول مرة أخرى."); }
            }
            @Override public void onAuthenticationError(int code, @NonNull CharSequence msg) {
                if (pub != null) drop(key);
                boolean cancel = code == BiometricPrompt.ERROR_USER_CANCELED || code == BiometricPrompt.ERROR_NEGATIVE_BUTTON || code == BiometricPrompt.ERROR_CANCELED;
                call.reject(cancel ? "أُلغيت البصمة." : "محاولات كثيرة أو مستشعر مشغول. ادخل بالرمز السري.");
            }
        }).authenticate(info, new BiometricPrompt.CryptoObject(s)));
    }
}
