package app.projectnou.phone;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** The token, encrypted with a key that never leaves the Android Keystore. The app's preferences hold only the sealed bytes. */
final class TokenStore {
    private static final String ALIAS = "nou_notion_token";
    private static final String SEALED = "token", IV = "iv";
    private final SharedPreferences prefs;

    TokenStore(Context context) { prefs = context.getSharedPreferences("nou_deck", Context.MODE_PRIVATE); }

    SharedPreferences prefs() { return prefs; }

    private static SecretKey key(boolean create) throws GeneralSecurityException, java.io.IOException {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        SecretKey existing = (SecretKey) store.getKey(ALIAS, null);
        if (existing != null || !create) return existing;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
        return generator.generateKey();
    }

    void save(String token) throws GeneralSecurityException, java.io.IOException {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key(true));
        byte[] sealed = cipher.doFinal(token.getBytes(StandardCharsets.UTF_8));
        prefs.edit().putString(SEALED, Base64.encodeToString(sealed, Base64.NO_WRAP)).putString(IV, Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP)).apply();
    }

    boolean has() { return prefs.contains(SEALED); }

    String load() throws GeneralSecurityException, java.io.IOException {
        SecretKey key = key(false);
        if (key == null || !has()) throw new GeneralSecurityException("No token");
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, Base64.decode(prefs.getString(IV, ""), Base64.NO_WRAP)));
        return new String(cipher.doFinal(Base64.decode(prefs.getString(SEALED, ""), Base64.NO_WRAP)), StandardCharsets.UTF_8);
    }

    void forget() {
        prefs.edit().clear().apply();
        try {
            KeyStore store = KeyStore.getInstance("AndroidKeyStore");
            store.load(null);
            store.deleteEntry(ALIAS);
        } catch (GeneralSecurityException | java.io.IOException ignored) { /* the sealed bytes are already gone */ }
    }
}
